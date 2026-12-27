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
      customer_name: o.customer_name ?? '', customer_phone: o.customer_phone ?? '',
      job_name: o.job_name ?? '',
      class_no: o.class_no ?? '', competency: o.competency ?? '', nis_nisn: o.nis_nisn ?? '',
      pkl_place: o.pkl_place ?? '', pkl_period: o.pkl_period ?? '', mentor_teacher: o.mentor_teacher ?? '',
      head_of_program: o.head_of_program ?? '', principal: o.principal ?? '',
      vice_principal_curriculum: o.vice_principal_curriculum ?? '', vice_principal_humas: o.vice_principal_humas ?? '',
      hrd_name: o.hrd_name ?? '', training_activity: o.training_activity ?? '',
      morning_shift_tasks: o.morning_shift_tasks ?? '', evening_shift_tasks: o.evening_shift_tasks ?? '',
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
      <PageHeader title={`Ubah ${data.order.order_code}`} subtitle="Nomor antrean, waktu masuk, status, dan prioritas tidak dapat diubah dari sini. Semua kolom opsional." />
      <OrderForm mode="edit" initial={initial} submitting={busy} onSubmit={(v) => save(v)} />
    </div>
  )
}
