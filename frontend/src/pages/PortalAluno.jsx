import { lazy, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Box, Button, Dialog, DialogContent, Stack, TextField, Typography } from '@mui/material'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import GradingOutlinedIcon from '@mui/icons-material/GradingOutlined'
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined'
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined'
import { clearSessionAluno, getAluno, getTokenAluno, postAluno, setSessionAluno } from '../api'
import { FUSO_INSTITUICAO, formatarDataBr } from '../formatters'
import { SeloTov } from '../Marca'
import { TOV } from '../theme'
import { EstadoVazio, Metadado, PilulaStatus, Regua, SkeletonCards, Superficie, TituloDialogo, useTelaDesktop } from '../ui'
import CalendarioGrade, { CalendarioAgenda, intervaloGrade } from './CalendarioGrade'

const MinhasFinancas = lazy(() => import('./MinhasFinancas'))

const SECOES = [
  { rotulo: 'Cadastro', caminho: '/aluno', Icone: BadgeOutlinedIcon },
  { rotulo: 'Pagamentos', caminho: '/aluno/pagamentos', Icone: PaymentsOutlinedIcon },
  { rotulo: 'Notas', caminho: '/aluno/notas', Icone: GradingOutlinedIcon },
  { rotulo: 'Calendário', caminho: '/aluno/calendario', Icone: CalendarMonthOutlinedIcon },
]
const NOTA = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
const MES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

function Consulta({ caminho, children }) {
  const [resultado, setResultado] = useState(null)
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getAluno(caminho, { signal: controller.signal })
      .then((dados) => { if (!controller.signal.aborted) setResultado({ caminho, dados }) })
      .catch((e) => { if (!controller.signal.aborted) setResultado({ caminho, erro: e.message }) })
    return () => controller.abort()
  }, [caminho, tentativa])

  if (resultado?.caminho !== caminho) return <SkeletonCards quantidade={2} altura={132} />
  if (resultado.erro) return (
    <Alert severity="error" action={<Button onClick={() => { setResultado(null); setTentativa((n) => n + 1) }}>Tentar novamente</Button>}>
      {resultado.erro}
    </Alert>
  )
  return children(resultado.dados)
}

function Cadastro() {
  return (
    <Consulta caminho="/cadastro">{(aluno) => (
      <Stack spacing={2}>
        <Superficie sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between">
            <Typography variant="h2" sx={{ overflowWrap: 'anywhere', fontSize: { xs: TOV.type.title, sm: TOV.type.titleLg } }}>{aluno.nome || 'Dados cadastrais'}</Typography>
            <Box><PilulaStatus status={aluno.status} /></Box>
          </Stack>
          <Box sx={{ mt: 3, display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', md: 'repeat(4,minmax(0,1fr))' }, gap: 2, overflowWrap: 'anywhere' }}>
            <Metadado rotulo="Matrícula" valor={aluno.cod_alu} />
            <Metadado rotulo="CPF" valor={`***.***.***-${aluno.cpf_final}`} />
            <Metadado rotulo="Nascimento" valor={formatarDataBr(aluno.dat_nas)} />
            <Metadado rotulo="Data do cadastro" valor={formatarDataBr(aluno.dat_cad)} />
            <Metadado rotulo="E-mail" valor={aluno.e_mail} sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }} />
            <Metadado rotulo="Celular" valor={aluno.celular} />
            <Metadado rotulo="Cidade" valor={[aluno.cidade, aluno.uf].filter(Boolean).join(' / ')} />
          </Box>
        </Superficie>
        <Superficie sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h3" sx={{ mb: 2, fontSize: TOV.type.titleSm }}>Minha turma</Typography>
          {aluno.turma ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' }, gap: 2 }}>
              <Metadado rotulo="Turma" valor={aluno.turma.nome} />
              <Metadado rotulo="Curso" valor={aluno.turma.curso} />
              <Metadado rotulo="Horário" valor={aluno.turma.horario} />
            </Box>
          ) : <Typography color="text.secondary">Seu cadastro está sem turma vinculada.</Typography>}
        </Superficie>
        <Typography color="text.secondary">Para corrigir seus dados, fale com a secretaria.</Typography>
      </Stack>
    )}</Consulta>
  )
}

function Notas() {
  return (
    <Consulta caminho="/notas">{({ notas }) => notas.length ? (
      <Stack spacing={1.5}>
        {notas.map((nota) => (
          <Superficie component="article" key={nota.id} sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography component="h2" variant="h3" sx={{ fontSize: TOV.type.titleSm, overflowWrap: 'anywhere' }}>{nota.materia_nome || 'Matéria'}</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
              {[nota.ano, nota.semestre && `${nota.semestre}º semestre`, nota.professor_nome].filter(Boolean).join(' · ')}
            </Typography>
            <Box sx={{ mt: 2, display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', sm: 'repeat(3,minmax(0,1fr))' }, gap: 2 }}>
              <Metadado rotulo="Nota" valor={nota.nota == null ? 'Aguardando lançamento' : NOTA.format(nota.nota)} />
              <Metadado rotulo="Faltas" valor={nota.falta} />
              {nota.dispensa && <Metadado rotulo="Dispensa" valor={nota.dispensa === 'S' ? 'Sim' : nota.dispensa === 'N' ? 'Não' : nota.dispensa} />}
            </Box>
          </Superficie>
        ))}
      </Stack>
    ) : <Superficie><EstadoVazio compacto titulo="Nenhuma nota lançada" /></Superficie>}</Consulta>
  )
}

function Calendario() {
  const [mes, setMes] = useState(() => {
    const partes = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_INSTITUICAO, month: 'numeric', year: 'numeric' }).formatToParts(new Date())
    return new Date(Number(partes.find(({ type }) => type === 'year').value), Number(partes.find(({ type }) => type === 'month').value) - 1, 1)
  })
  const [aula, setAula] = useState(null)
  const telaDesktop = useTelaDesktop()
  const periodo = new URLSearchParams(intervaloGrade(mes))
  const mudarMes = (delta) => setMes((atual) => new Date(atual.getFullYear(), atual.getMonth() + delta, 1))

  return (
    <Stack spacing={2}>
      <Superficie sx={{ px: { xs: 1, sm: 2 }, py: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Button variant="outlined" onClick={() => mudarMes(-1)} aria-label="Mês anterior">Anterior</Button>
        <Typography component="h2" variant="h3" aria-live="polite" sx={{ textAlign: 'center', textTransform: 'capitalize', fontSize: { xs: TOV.type.body, sm: TOV.type.titleSm } }}>{MES.format(mes)}</Typography>
        <Button variant="outlined" onClick={() => mudarMes(1)} aria-label="Próximo mês">Próximo</Button>
      </Superficie>
      <Consulta key={periodo.toString()} caminho={`/calendario?${periodo}`}>{({ aulas, turma }) => turma ? (
        <>
          <Typography color="text.secondary">{turma.nome}</Typography>
          {telaDesktop ? (
            <Superficie sx={{ overflowX: 'auto' }}><CalendarioGrade mes={mes} aulas={aulas} onSelecionar={setAula} /></Superficie>
          ) : <CalendarioAgenda mes={mes} aulas={aulas} onSelecionar={setAula} />}
        </>
      ) : <Superficie><EstadoVazio compacto titulo="Sem turma vinculada" descricao="O calendário ficará disponível quando a secretaria vincular uma turma ao seu cadastro." /></Superficie>}</Consulta>
      <Dialog open={!!aula} onClose={() => setAula(null)} maxWidth="sm" fullWidth>
        {aula && <>
          <TituloDialogo onFechar={() => setAula(null)}>{aula.materia_nome}</TituloDialogo>
          <DialogContent>
            <Stack spacing={2} sx={{ overflowWrap: 'anywhere' }}>
              {aula.status === 'CANCELADA' && <Alert severity="warning">Aula cancelada</Alert>}
              <Metadado rotulo="Data" valor={formatarDataBr(aula.data)} />
              <Metadado rotulo="Horário" valor={[aula.hora_inicio, aula.hora_fim].filter(Boolean).join(' – ')} />
              <Metadado rotulo="Professor(a)" valor={aula.professor_nome} />
              <Metadado rotulo="Local" valor={aula.local} />
              <Metadado rotulo="Conteúdo" valor={aula.tema} />
            </Stack>
          </DialogContent>
        </>}
      </Dialog>
    </Stack>
  )
}

export default function PortalAluno() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [senhaInicial, setSenhaInicial] = useState(() => sessionStorage.getItem('tov_senha_inicial') === '1')
  const [senhaAberta, setSenhaAberta] = useState(false)
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [erroSenha, setErroSenha] = useState('')
  const [salvandoSenha, setSalvandoSenha] = useState(false)
  if (!getTokenAluno()) return <Navigate to="/aluno/login" replace state={{ retorno: pathname }} />
  const secao = SECOES.find(({ caminho }) => caminho === pathname.replace(/\/$/, '')) || SECOES[0]

  function sair() {
    clearSessionAluno()
    navigate('/aluno/login', { replace: true })
  }

  async function trocarSenha(event) {
    event.preventDefault()
    setErroSenha('')
    if (nova !== confirmacao) { setErroSenha('As senhas precisam ser iguais.'); return }
    setSalvandoSenha(true)
    try {
      const resposta = await postAluno('/senha', { senha_atual: atual, nova_senha: nova })
      setSessionAluno(resposta.token)
      sessionStorage.removeItem('tov_senha_inicial')
      setSenhaInicial(false)
      setSenhaAberta(false)
      setAtual(''); setNova(''); setConfirmacao('')
    } catch (e) { setErroSenha(e.message) } finally { setSalvandoSenha(false) }
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: TOV.canvas }}>
      <Box component="header" sx={{ bgcolor: TOV.graphite, color: TOV.onDark }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ maxWidth: 1140, mx: 'auto', px: { xs: 2, sm: 3 }, py: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <SeloTov />
            <Typography sx={{ fontFamily: TOV.fontHead, fontWeight: 700, fontSize: TOV.type.titleSm }}>Portal do aluno</Typography>
          </Stack>
          <Stack direction="row"><Button onClick={() => setSenhaAberta(true)} sx={{ color: TOV.onDark }}>Trocar senha</Button><Button onClick={sair} startIcon={<LogoutOutlinedIcon />} sx={{ color: TOV.onDark, flexShrink: 0 }}>Sair</Button></Stack>
        </Stack>
      </Box>
      <Box component="nav" aria-label="Seções do portal" sx={{ bgcolor: TOV.surface, borderBottom: `1px solid ${TOV.divider}` }}>
        <Box sx={{ maxWidth: 1140, mx: 'auto', display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', px: { sm: 3 } }}>
          {SECOES.map(({ rotulo, caminho, Icone }) => (
            <Button
              key={caminho} component={NavLink} to={caminho} end
              sx={{
                display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 0.5,
                minWidth: 0, px: { xs: 0, sm: 0.5 }, py: 1.5,
                fontSize: { xs: TOV.type.bodySm, sm: TOV.type.body },
                borderRadius: TOV.radiusSm, color: TOV.graphite, borderBottom: '2px solid transparent',
                '&.active': { color: TOV.primary, bgcolor: TOV.coralTint, borderColor: TOV.primary },
              }}
            >
              <Icone fontSize="small" />{rotulo}
            </Button>
          ))}
        </Box>
      </Box>
      <Box component="main" sx={{ maxWidth: 1140, mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
        {senhaInicial && <Alert severity="warning" sx={{ mb: 2 }} action={<Button onClick={() => setSenhaAberta(true)}>Trocar senha</Button>}>Sua senha inicial é sua data de nascimento. Troque-a por uma senha pessoal.</Alert>}
        <Regua sx={{ mb: 1.5 }} />
        <Typography variant="h1" sx={{ mb: 2.5, fontSize: { xs: TOV.type.titleLg, sm: TOV.type.displaySm } }}>{secao.rotulo}</Typography>
        <Routes>
          <Route index element={<Cadastro />} />
          <Route path="pagamentos" element={<MinhasFinancas portal />} />
          <Route path="notas" element={<Notas />} />
          <Route path="calendario" element={<Calendario />} />
          <Route path="*" element={<Navigate to="/aluno" replace />} />
        </Routes>
      </Box>
      <Dialog open={senhaAberta} onClose={() => setSenhaAberta(false)} maxWidth="xs" fullWidth>
        <TituloDialogo onFechar={() => setSenhaAberta(false)}>Trocar senha</TituloDialogo>
        <DialogContent><Stack component="form" onSubmit={trocarSenha} spacing={2} sx={{ pt: 1 }}>
          {erroSenha && <Alert severity="error">{erroSenha}</Alert>}
          <TextField label="Senha atual" type="password" autoComplete="current-password" required value={atual} onChange={(e) => setAtual(e.target.value)} />
          <TextField label="Nova senha" type="password" autoComplete="new-password" required value={nova} onChange={(e) => setNova(e.target.value)} helperText="Use pelo menos 10 caracteres, diferentes do CPF e da data de nascimento." />
          <TextField label="Confirmar nova senha" type="password" autoComplete="new-password" required value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} />
          <Button type="submit" variant="contained" disabled={salvandoSenha}>{salvandoSenha ? 'Salvando…' : 'Salvar senha'}</Button>
        </Stack></DialogContent>
      </Dialog>
    </Box>
  )
}
