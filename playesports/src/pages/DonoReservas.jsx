import { useEffect, useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import DonoNav from '../components/DonoNav'
import Header from '../components/Header'
import { Search } from '../components/Icons'
import { brl, hhmm, dataBR, statusEfetivo, inicialDe } from '../utils'
import './dono.css'

const ABAS = [['pendente', 'Pendentes'], ['agendado', 'Agendados'], ['finalizado', 'Finalizados'], ['cancelado', 'Cancelados']]
const ROTULO = { pendente: 'Solicitado', agendado: 'Agendado', finalizado: 'Agendado', cancelado: 'Cancelado' }

// true se o jogo já começou (aí não dá mais para cancelar)
const jaComecou = (r) => new Date(`${r.data}T${String(r.horario_inicio).slice(0, 5)}:00`) <= new Date()

export default function DonoReservas() {
  const nav = useNavigate()
  const [lista, setLista] = useState([])
  const [params] = useSearchParams()
  const inicial = params.get('aba')
  const [aba, setAba] = useState(ABAS.some(([k]) => k === inicial) ? inicial : 'pendente')
  const [busca, setBusca] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [ocupada, setOcupada] = useState('')

  async function carregar() {
    const { data: u } = await supabase.auth.getUser()
    if (!u.user) return nav('/login?area=dono')
    // o banco (RLS) só devolve reservas das quadras deste dono
    const { data } = await supabase
      .from('reservas')
      .select('*, quadras(nome, foto_url), usuarios(nome, telefone)')
      .order('data', { ascending: true })
      .order('horario_inicio', { ascending: true })
    setLista(data || [])
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [])

  // aceitar = 'agendado' (confirmada) | recusar = 'cancelado' (horário volta a ficar livre)
  async function responder(r, novoStatus) {
    setErro(''); setOcupada(r.id)
    const { error } = await supabase.from('reservas').update({ status: novoStatus }).eq('id', r.id)
    setOcupada('')
    if (error) return setErro('Não foi possível responder: ' + error.message)
    carregar()
  }

  // dono cancela uma reserva já confirmada; o n8n avisa o cliente no WhatsApp
  async function cancelar(r) {
    const ok = window.confirm(
      `Cancelar a reserva de ${r.usuarios?.nome || 'cliente'} em ${dataBR(r.data)} às ${hhmm(r.horario_inicio)}h?\n\nO cliente será avisado pelo WhatsApp.`
    )
    if (!ok) return
    setErro(''); setOcupada(r.id)
    const { error } = await supabase
      .from('reservas')
      .update({ status: 'cancelado', cancelado_por: 'dono' })
      .eq('id', r.id)
      .eq('status', 'agendado')
    setOcupada('')
    if (error) return setErro('Não foi possível cancelar: ' + error.message)
    carregar()
  }

  const filtradas = lista.filter((r) => statusEfetivo(r) === aba &&
    `${r.quadras?.nome} ${r.usuarios?.nome} ${r.codigo} ${r.data}`.toLowerCase().includes(busca.toLowerCase()))
  const total = filtradas.filter(() => aba !== 'cancelado').reduce((s, r) => s + Number(r.valor_total), 0)

  return (
    <div className="tela">
      <Header titulo="Reservas recebidas" voltar={false}>
        <div className="abas">{ABAS.map(([k, l]) => <button key={k} className={aba === k ? 'ativo' : ''} onClick={() => setAba(k)}>{l}</button>)}</div>
      </Header>
      <main className="conteudo">
        <label className="busca escura"><Search /><input placeholder="Busque por cliente, quadra ou data" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        {erro && <p className="auth-erro" role="alert">{erro}</p>}
        {carregando && <p className="muted">Carregando...</p>}
        {!carregando && filtradas.length === 0 && <p className="muted">Nenhuma reserva aqui.</p>}
        {filtradas.length > 0 && aba !== 'cancelado' && (
          <p className="muted">{filtradas.length} reserva(s) · total {brl(total)}</p>
        )}
        {filtradas.map((r) => (
          <div className="card-reserva" key={r.id}>
            <div className="card-reserva-topo"><span>{ROTULO[aba]} em {dataBR((r.criado_em || r.data).slice(0, 10))}</span><span className="codigo">{r.codigo}</span></div>
            <div className="card-reserva-corpo">
              {r.quadras?.foto_url ? <img className="avatar" src={r.quadras.foto_url} alt="" /> : <div className="avatar">{inicialDe(r.quadras?.nome)}</div>}
              <div><strong>{r.quadras?.nome}</strong>
                <div className="mini">📅 {dataBR(r.data)}</div>
                <div className="mini verde">🕒 {hhmm(r.horario_inicio)}h - {hhmm(r.horario_fim)}h</div>
                <div className="mini">👤 {r.usuarios?.nome || 'Cliente'}{r.usuarios?.telefone ? ` · ${r.usuarios.telefone}` : ''}</div>
                <div className="mini">{brl(r.valor_total)}{r.colete ? ' · com colete' : ''}</div></div>
            </div>
            {aba === 'pendente' && (
              <div className="dono-resposta card-acoes">
                <button className="aceitar" disabled={ocupada === r.id} onClick={() => responder(r, 'agendado')}>Aceitar</button>
                <button className="recusar" disabled={ocupada === r.id} onClick={() => responder(r, 'cancelado')}>Recusar</button>
              </div>
            )}
            {aba === 'agendado' && !jaComecou(r) && (
              <button className="btn-cancelar" disabled={ocupada === r.id} onClick={() => cancelar(r)}>
                {ocupada === r.id ? 'Cancelando...' : 'Cancelar reserva'}
              </button>
            )}
          </div>
        ))}
      </main>
      <DonoNav />
    </div>
  )
}