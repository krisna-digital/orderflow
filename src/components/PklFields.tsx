import { Building2, CalendarClock, FileSignature, UserRound } from 'lucide-react'
import { Field, Input, Section, Textarea } from './ui'
import { FIELD_LABEL, FIELD_MAX, FIELD_PLACEHOLDER, sanitizeWhatsAppInput, type PklFieldKey } from '../lib/pkl'

interface Props {
  value: Partial<Record<PklFieldKey, string | null>>
  onChange: (key: PklFieldKey, value: string) => void
  errors?: Partial<Record<PklFieldKey, string>>
}

/** Bagian formulir data siswa, PKL, penandatangan, dan kegiatan (dipakai form publik & admin). */
export function PklFields({ value, onChange, errors }: Props) {
  const text = (key: PklFieldKey, opts?: { textarea?: boolean; rows?: number; className?: string; hint?: string }) => {
    const phone = key === 'customer_phone'
    const handle = (raw: string) => onChange(key, phone ? sanitizeWhatsAppInput(raw).slice(0, FIELD_MAX[key]) : raw)
    return (
      <Field label={FIELD_LABEL[key]} hint={opts?.hint} error={errors?.[key]} className={opts?.className}>
        {opts?.textarea ? (
          <Textarea
            value={value[key] ?? ''}
            maxLength={FIELD_MAX[key]}
            rows={opts.rows ?? 3}
            placeholder={FIELD_PLACEHOLDER[key]}
            onChange={(e) => handle(e.target.value)}
          />
        ) : (
          <Input
            value={value[key] ?? ''}
            maxLength={FIELD_MAX[key]}
            placeholder={FIELD_PLACEHOLDER[key]}
            type={phone ? 'tel' : undefined}
            inputMode={phone ? 'tel' : undefined}
            autoComplete={phone ? 'tel' : 'off'}
            onChange={(e) => handle(e.target.value)}
          />
        )}
      </Field>
    )
  }

  return (
    <>
      <Section title="Data Siswa" icon={UserRound}>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('customer_name')}
          {text('customer_phone', { hint: 'Awali dengan 0, bukan 62 atau +62. Contoh: 081234567890.' })}
          {text('class_no')}
          {text('competency')}
          {text('nis_nisn')}
        </div>
      </Section>

      <Section title="Data PKL" icon={Building2}>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('pkl_place')}
          {text('pkl_period')}
          {text('mentor_teacher')}
          {text('hrd_name')}
        </div>
      </Section>

      <Section title="Penandatangan Laporan" icon={FileSignature}>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('head_of_program', { className: 'sm:col-span-2' })}
          {text('principal')}
          {text('vice_principal_curriculum')}
          {text('vice_principal_humas', { className: 'sm:col-span-2' })}
        </div>
      </Section>

      <Section title="Jam & Kegiatan Selama Training" icon={CalendarClock}>
        <div className="grid gap-4">
          {text('training_activity', { textarea: true, rows: 4 })}
          <div className="grid gap-4 sm:grid-cols-2">
            {text('morning_shift_tasks', { textarea: true, rows: 3 })}
            {text('evening_shift_tasks', { textarea: true, rows: 3 })}
          </div>
        </div>
      </Section>
    </>
  )
}
