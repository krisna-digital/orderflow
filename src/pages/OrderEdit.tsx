import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ErrorState, PageHeader, Skeleton } from '../components/ui'
import { OrderForm, emptyInput } from '../components/OrderForm'
import { useToast } from '../components/Toast'
import { useAsync } from '../hooks/useAsync'
import { errMsg } from '../lib/supabase'
import { fetchDetail, updateOrder } from '../services/orders'
import type { OrderInput } from '../types/db'

export default function OrderEdit() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { toast } = useToast()
  const { data, loading, error, reload } = useAsync(() => fetchDetail(id), [id])
  const [busy, setBusy] = useState(false)

  const initial = useMemo<OrderInput>(() => {
    const o = data?.order
    if (!o) return emptyInput()
    return {
      customer_name: o.customer_name, customer_phone: o.customer_phone ?? '', category_id: o.category_id ?? '',
      job_name: o.job_name, specification: o.specification ?? '', size: o.size ?? '', material: o.material ?? '',
      quantity: o.quantity, color: o.color ?? '', notes: o.notes ?? '', admin_notes: o.admin_notes ?? '',
      deadline: o.deadline ?? '', estimated_completion: o.estimated_completion ?? '',
      price: Number(o.price), discount: Number(o.discount), down_payment: Number(o.down_payment),
    }
  }, [data])

  async function save(v: OrderInput) {
    setBusy(true)
    try {
      await updateOrder(id, v)
      toast('Perubahan disimpan')
      nav(`/orders/${id}`)
    } catch (e) { toast(errMsg(e), 'error') } finally { setBusy(false) }
  }

  if (loading) return <Skeleton className="h-96" />
  if (error || !data) return <ErrorState message={error ?? 'Tidak ditemukan'} onRetry={() => void reload()} />
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Ubah ${data.order.order_code}`} subtitle="Nomor pesanan, waktu masuk, status, dan prioritas tidak dapat diubah dari sini." />
      <OrderForm mode="edit" initial={initial} submitting={busy} onSubmit={(v) => save(v)} />
    </div>
  )
}
