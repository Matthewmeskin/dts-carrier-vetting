import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { logCarrierEvent } from '@/lib/auditLog'
import { getSessionUser } from '@/lib/authServer'
import { ROLE_LABEL } from '@/lib/roles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const BUCKET = 'carrier-documents'
const SIGNED_URL_TTL = 60 * 60 // 1 hour

const DOC_TYPE_LABELS: Record<string, string> = {
  broker_carrier_agreement: 'Broker-Carrier Agreement',
  tariff: 'Carrier Tariff / Alt. Agreement',
  w9: 'W-9',
  insurance_cert: 'Insurance Certificate',
  noa: 'Notice of Assignment (NOA)',
  exception_note: 'Exception Note',
  osint_report: 'OSINT Report',
  fmcsa_screenshot: 'FMCSA Screenshot',
  safety_plan: 'Safety Letter',
  payment_vetting_log: 'Payment Vetting Log',
  other: 'Document',
}

// GET — list all documents for a carrier, with a fresh signed URL for each
// file stored in Supabase Storage (Google Drive docs keep their view link).
export async function GET(
  _request: Request,
  { params }: { params: { dot: string } }
) {
  try {
    const dot = params.dot
    const { data: rows, error } = await supabaseAdmin
      .from('vetting_documents')
      .select('*')
      .eq('dot_number', dot)
      .order('uploaded_at', { ascending: false })
    if (error) throw error

    const documents = await Promise.all(
      (rows ?? []).map(async (d: any) => {
        let url: string | null = d.google_drive_view_url ?? null
        if (d.storage_path) {
          const { data: signed } = await supabaseAdmin.storage
            .from(d.storage_bucket || BUCKET)
            .createSignedUrl(d.storage_path, SIGNED_URL_TTL)
          url = signed?.signedUrl ?? null
        }
        return { ...d, url }
      })
    )

    return NextResponse.json({ documents })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Unknown error' }, { status: 500 })
  }
}

// DELETE — remove a single document (by ?id=). Deletes the stored file from
// Storage and the metadata row, and records it on the Activity timeline. Used
// by the payment-vetting panel to clear out test reports.
export async function DELETE(
  request: Request,
  { params }: { params: { dot: string } }
) {
  try {
    const dot = params.dot
    const id = new URL(request.url).searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'Missing document id' }, { status: 400 })
    }

    // Scope the lookup to this carrier so an id can't delete another's doc.
    const { data: doc, error: findError } = await supabaseAdmin
      .from('vetting_documents')
      .select('*')
      .eq('id', id)
      .eq('dot_number', dot)
      .maybeSingle()
    if (findError) throw findError
    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    // Best-effort remove the underlying file, then the metadata row.
    if ((doc as any).storage_path) {
      await supabaseAdmin.storage
        .from((doc as any).storage_bucket || BUCKET)
        .remove([(doc as any).storage_path])
    }
    const { error: delError } = await supabaseAdmin
      .from('vetting_documents')
      .delete()
      .eq('id', id)
      .eq('dot_number', dot)
    if (delError) throw delError

    const typeLabel =
      DOC_TYPE_LABELS[String((doc as any).document_type ?? '')] ?? 'Document'
    const user = await getSessionUser()
    const actor = user
      ? `${user.fullName || user.email}${user.role ? ` (${ROLE_LABEL[user.role]})` : ''}`
      : 'DTS'
    await logCarrierEvent({
      dot,
      carrierId: (doc as any).carrier_id ?? null,
      type: 'document_delete',
      summary: `Deleted ${typeLabel}${(doc as any).file_name ? `: ${(doc as any).file_name}` : ''}`,
      actor,
    })

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Unknown error' }, { status: 500 })
  }
}

// POST — record a document that the client already uploaded to Supabase Storage
// via a signed upload URL (see ./sign). We take metadata + the storage path in
// JSON — NOT the file bytes — so uploads of any size bypass Vercel's 4.5 MB
// serverless request-body limit (which previously rejected large PDFs with a
// non-JSON 413).
export async function POST(
  request: Request,
  { params }: { params: { dot: string } }
) {
  try {
    const dot = params.dot

    const { data: carrier, error: carrierError } = await supabaseAdmin
      .from('carriers')
      .select('id, dot_number')
      .eq('dot_number', dot)
      .single()
    if (carrierError || !carrier) {
      return NextResponse.json({ error: 'Carrier not found' }, { status: 404 })
    }

    const body = await request.json().catch(() => null)
    const storagePath = body?.storagePath ? String(body.storagePath) : null
    if (!storagePath) {
      return NextResponse.json({ error: 'Missing storagePath' }, { status: 400 })
    }

    // A payment vetting log is the AI's report, filed by the payment vetting
    // workflow (webhooks/payment-vetting-result). An invoice uploaded under this
    // type would stand in for it and the AI check would never run.
    if (String(body.documentType ?? '') === 'payment_vetting_log') {
      return NextResponse.json(
        {
          error:
            'A payment vetting log cannot be uploaded by hand. Run payment vetting with the invoice instead (Run vetting log in the payables portal, or Payment vetting on this carrier), and the AI files the log.',
        },
        { status: 400 }
      )
    }

    const docRow = {
      carrier_id: (carrier as any).id,
      dot_number: dot,
      document_type: body.documentType ? String(body.documentType) : null,
      file_name: body.fileName ? String(body.fileName) : null,
      file_size_bytes:
        typeof body.fileSizeBytes === 'number' ? body.fileSizeBytes : null,
      mime_type: body.mimeType ? String(body.mimeType) : null,
      storage_bucket: BUCKET,
      storage_path: storagePath,
      uploaded_by: body.uploadedBy ? String(body.uploadedBy) : null,
      // Optionally tie the upload to a specific vetting review.
      vetting_record_id: body.vettingRecordId ? String(body.vettingRecordId) : null,
    }

    const { data: document, error: insertError } = await supabaseAdmin
      .from('vetting_documents')
      .insert([docRow])
      .select('*')
      .single()
    if (insertError) throw insertError

    const { data: signed } = await supabaseAdmin.storage
      .from(BUCKET)
      .createSignedUrl(storagePath, SIGNED_URL_TTL)

    // Record the upload on the carrier's Activity timeline (audit trail).
    const typeLabel =
      DOC_TYPE_LABELS[String(body.documentType ?? '')] ?? 'Document'
    const user = await getSessionUser()
    const actor =
      (body.uploadedBy ? String(body.uploadedBy) : '') ||
      (user ? `${user.fullName || user.email}${user.role ? ` (${ROLE_LABEL[user.role]})` : ''}` : 'DTS')
    await logCarrierEvent({
      dot,
      carrierId: (carrier as any).id ?? null,
      type: 'document_upload',
      summary: `Uploaded ${typeLabel}${body.fileName ? `: ${body.fileName}` : ''}`,
      actor,
    })

    return NextResponse.json({
      document: { ...document, url: signed?.signedUrl ?? null },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Unknown error' }, { status: 500 })
  }
}
