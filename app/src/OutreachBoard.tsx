import { useMemo, useState } from 'react'
import type { NetHospital, Patient } from './types'

type Trigger = 'virus' | 'air' | 'followup'
const LABEL: Record<Trigger, string> = { virus: 'Flu/RSV surge', air: 'Bad air', followup: 'Follow-up overdue' }
const COND: Record<string, string> = { asthma: 'asthma', copd: 'COPD', diabetes: 'diabetes', heart_disease: 'heart disease' }

function message(t: Trigger, p: Patient, h: NetHospital) {
  const first = p.name.split(' ')[0]
  if (t === 'virus') return `Hi ${first}, this is ${h.name}. Flu and RSV are picking up around ${h.city}. We'd be glad to help you get a flu shot or a quick check-in before it peaks. Reply YES to schedule, or call (555) 010-0000. Reply STOP to opt out.`
  if (t === 'air') return `Hi ${first}, this is ${h.name}. Air quality around ${h.city} may be unhealthy tomorrow. If you use an inhaler, keep it close and limit time outdoors. Need a refill or a visit? Reply YES. Reply STOP to opt out.`
  return `Hi ${first}, it's been about ${Math.round(p.last_visit_days / 30)} months since your last visit with ${h.name}. Would you like to schedule a check-in? Reply YES, or call (555) 010-0000. Reply STOP to opt out.`
}

// High-risk patients for the active trigger, a message preview, and a simulated send.
export default function OutreachBoard({ h, sent, setSent }: {
  h: NetHospital; sent: Record<string, string>; setSent: (s: Record<string, string>) => void
}) {
  const [trigger, setTrigger] = useState<Trigger>('virus')
  const [airSim, setAirSim] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [preview, setPreview] = useState<string | null>(null)
  const list = useMemo(() => h.patients.filter((p) => p.flags.some((f) => f.type === trigger)), [h, trigger])
  const active = trigger !== 'air' || airSim
  const toggle = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); setSel(s) }
  const pp = list.find((p) => p.id === preview) ?? list.find((p) => sel.has(p.id)) ?? list[0]
  const send = () => {
    const now = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const next = { ...sent }
    for (const id of sel) {
      const p = h.patients.find((x) => x.id === id)
      if (p) next[`${trigger}|${id}`] = `${p.contact === 'SMS' ? 'Text' : 'Email'} sent ${now}`
    }
    setSent(next)
    setSel(new Set())
  }
  const sentCount = list.filter((p) => sent[`${trigger}|${p.id}`]).length
  return (
    <div className="outreachb">
      <div className="sim-banner">Connected to: EHR (simulated patients: made-up names, 555 numbers, example.com emails; conditions follow
        this area's real CDC health rates). Messages are simulated: nothing is sent.</div>
      <div className="row">
        {(['virus', 'air', 'followup'] as Trigger[]).map((t) => (
          <button key={t} className={trigger === t ? 'active' : ''} onClick={() => { setTrigger(t); setSel(new Set()); setPreview(null) }}>
            {LABEL[t]} ({h.patients.filter((p) => p.flags.some((f) => f.type === t)).length})
          </button>
        ))}
      </div>
      <div className="headline-text">
        {trigger === 'virus' && (h.surge
          ? <>Flu and RSV are rising around {h.city}. <b>{list.length} patients</b> are at high risk (75+, under 2, 65+ with a chronic condition, or COPD). Reach them before the peak.</>
          : <>No respiratory surge expected; these {list.length} high-risk patients are for routine outreach.</>)}
        {trigger === 'air' && (airSim
          ? <>Simulated bad-air day: <b>{list.length} patients</b> with asthma or COPD should hear from you a day ahead.</>
          : <>No unhealthy air forecast for {h.city} today. <button className="link-btn" onClick={() => setAirSim(true)}>Simulate a bad-air day</button> to see who you'd reach.</>)}
        {trigger === 'followup' && <><b>{list.length} patients</b> with a chronic condition haven't been seen in over 9 months.</>}
      </div>
      {active && (
        <div className="outreach-body">
          <div className="ptable-wrap">
            <table className="ptable">
              <thead><tr>
                <th><input type="checkbox" checked={sel.size > 0 && sel.size === list.filter((p) => !sent[`${trigger}|${p.id}`]).length}
                  onChange={(e) => setSel(e.target.checked ? new Set(list.filter((p) => !sent[`${trigger}|${p.id}`]).map((p) => p.id)) : new Set())} /></th>
                <th>Patient</th><th>Age</th><th>Zip</th><th>Conditions</th><th>Last visit</th><th>Contact</th><th>Status</th>
              </tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className={preview === p.id ? 'sel' : ''} onClick={() => setPreview(p.id)}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" disabled={!!sent[`${trigger}|${p.id}`]} checked={sel.has(p.id)} onChange={() => toggle(p.id)} /></td>
                    <td>{p.name}</td><td>{p.age}</td><td>{p.zip}</td>
                    <td>{p.conditions.map((c) => COND[c] ?? c).join(', ') || '–'}</td>
                    <td>{p.last_visit_days < 60 ? `${p.last_visit_days} days` : `${Math.round(p.last_visit_days / 30)} mo`}</td>
                    <td>{p.contact}</td>
                    <td className={sent[`${trigger}|${p.id}`] ? 'okc' : 'muted'}>{sent[`${trigger}|${p.id}`] ?? 'Not contacted'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <aside className="msg">
            <b>Message preview</b>
            {pp && <>
              <div className="muted small">To {pp.name} by {pp.contact === 'SMS' ? `text ${pp.phone}` : `email ${pp.email}`}</div>
              <div className={`bubble ${pp.contact === 'SMS' ? 'sms' : 'email'}`}>{message(trigger, pp, h)}</div>
            </>}
            <button className="primary" disabled={sel.size === 0} onClick={send}>
              Send to {sel.size} selected (simulated)
            </button>
            <div className="muted small">{sentCount} of {list.length} contacted. In production this goes through the hospital's own messaging system and respects opt-outs.</div>
          </aside>
        </div>
      )}
    </div>
  )
}
