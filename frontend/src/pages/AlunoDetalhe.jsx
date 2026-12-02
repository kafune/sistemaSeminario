import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, Grid,
  Menu, MenuItem, Snackbar, Tab, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import DescriptionIcon from '@mui/icons-material/Description'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import { api, abrirArquivo } from '../api'
import { TOV } from '../theme'
import {
  AvatarIniciais, CartaoLista, DialogoConfirmacao, LinhaCartao, LinkVoltar, PilulaStatus,
  EstadoErro, Regua, SkeletonCards, Superficie, TituloDialogo, acaoTabelaSx, cardSx,
  resetBotao, useDialogoTelaCheia, useTelaDesktop,
} from '../ui'
import { formatarCpfInput, formatarDataBr } from '../formatters'
import AlunoForm from './AlunoForm'
import AcessoPortalAluno from './AcessoPortalAluno'
import FinanceiroAlunoPainel from './FinanceiroAlunoPainel'

function Campo({ rotulo, valor }) {
  return (
    <Box>
      <Box sx={{ fontSize: TOV.type.caption, color: TOV.caption, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.5 }}>{rotulo}</Box>
      <Box sx={{ fontSize: TOV.type.body, fontWeight: 600, overflowWrap: 'anywhere' }}>{valor || '—'}</Box>
    </Box>
  )
}

function CardResumo({ rotulo, valor, escuro, offwhite, corValor }) {
  // Sem valor, o travessão vai em corpo de texto e cor de legenda: em 44px
  // ele vira uma barra preta que lê como tarja, não como "sem informação".
  const vazio = valor == null || valor === '' || valor === '—'
  return (
    // `bgcolor: undefined` no sx apagaria o grafite da variante `inverse`
    // (o espalhamento de objeto não ignora chaves indefinidas).
    <Superficie variante={escuro ? 'inverse' : 'base'} sx={{ ...(offwhite ? { bgcolor: TOV.canvas } : null), p: '24px' }}>
      <Box sx={{ fontSize: TOV.type.overline, textTransform: 'uppercase', letterSpacing: '.2em', color: escuro ? TOV.onDarkMuted : TOV.caption, fontFamily: TOV.fontHead, fontWeight: 600 }}>{rotulo}</Box>
      {vazio ? (
        <Box sx={{ fontSize: TOV.type.body, mt: 1, color: escuro ? TOV.onDarkMuted : TOV.caption }}>Sem registro</Box>
      ) : (
        <Box sx={{ fontFamily: escuro ? TOV.fontHead : TOV.fontBody, fontWeight: 700, fontSize: escuro ? 44 : 17, mt: 1, color: corValor, overflowWrap: 'anywhere' }}>{valor}</Box>
      )}
    </Superficie>
  )
}

function numeroWhatsApp(celular) {
  let numero = String(celular || '').replace(/\D/g, '')
  if (numero.length === 10 || numero.length === 11) numero = `55${numero}`
  return numero.startsWith('55') && numero.length >= 12 ? numero : null
}

function formatarTelefone(valor) {
  const digitos = String(valor || '').replace(/\D/g, '')
  if (digitos.length === 11) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`
  if (digitos.length === 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`
  return valor
}

// Tela de balcão: só o miolo do CPF fica à vista; o número inteiro aparece
// sob clique, para reduzir a exposição por ombro.
function mascararCpf(cpf) {
  const digitos = String(cpf || '').replace(/\D/g, '')
  if (digitos.length !== 11) return '***.***.***-**'
  return `***.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-**`
}

export default function AlunoDetalhe() {
  const { codAlu } = useParams()
  const [aluno, setAluno] = useState(null)
  const [notas, setNotas] = useState([])
  const [aba, setAba] = useState(0)
  const [editando, setEditando] = useState(false)
  const [confirmarExclusao, setConfirmarExclusao] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [documentosAnchor, setDocumentosAnchor] = useState(null)
  const [mostrarCpf, setMostrarCpf] = useState(false)
  const [msg, setMsg] = useState('')
  const [erroCarga, setErroCarga] = useState('')
  const [carregando, setCarregando] = useState(true)
  const navigate = useNavigate()
  const telaDesktop = useTelaDesktop()
  const telaCheiaNota = useDialogoTelaCheia()

  // Lançamento avulso de nota: a única via para registrar uma dispensa e para
  // corrigir um lançamento antigo. Os três endpoints existiam sem nenhuma
  // tela (AUDITORIA.md G1).
  const [formNota, setFormNota] = useState(null)
  const [notaEditando, setNotaEditando] = useState(null)
  const [notaExcluindo, setNotaExcluindo] = useState(null)
  const [salvandoNota, setSalvandoNota] = useState(false)
  const [materiasNota, setMateriasNota] = useState([])

  const carregar = useCallback(() => {
    setCarregando(true)
    setErroCarga('')
    api.get(`/alunos/${codAlu}`)
      .then(setAluno)
      .catch((e) => setErroCarga(e.message))
      .finally(() => setCarregando(false))
    api.get(`/notas/aluno/${codAlu}`).then((r) => setNotas(r.notas)).catch(() => setNotas([]))
  }, [codAlu])

  useEffect(() => { carregar() }, [carregar])

  const { media, faltas } = useMemo(() => {
    const comNota = notas.filter((n) => n.nota != null)
    const soma = comNota.reduce((s, n) => s + Number(n.nota), 0)
    const totalFaltas = notas.reduce((s, n) => s + (n.falta || 0), 0)
    return {
      media: comNota.length ? (soma / comNota.length) : null,
      faltas: totalFaltas,
    }
  }, [notas])

  function abrirNota(nota) {
    setNotaEditando(nota || null)
    setFormNota(nota
      ? {
        cod_mat: nota.cod_mat ?? null,
        nota: nota.nota != null ? String(nota.nota).replace('.', ',') : '',
        falta: nota.falta != null ? String(nota.falta) : '',
        ano: nota.ano || '',
        semestre: nota.semestre || '',
        cursou: nota.cursou || 'S',
        dispensa: nota.dispensa || '',
        cod_pro: nota.cod_pro ?? null,
        cod_tur: nota.cod_tur ?? null,
      }
      : {
        cod_mat: null,
        nota: '',
        falta: '',
        ano: String(new Date().getFullYear()),
        semestre: '1',
        cursou: 'S',
        dispensa: '',
        cod_pro: null,
        cod_tur: null,
      })
    if (materiasNota.length === 0) {
      api.getCached('/materias').then(setMateriasNota).catch(() => setMateriasNota([]))
    }
  }

  async function salvarNota() {
    setSalvandoNota(true)
    const numero = formNota.nota.trim() ? Number(formNota.nota.replace(',', '.')) : null
    const corpo = {
      cod_mat: formNota.cod_mat,
      nota: Number.isFinite(numero) ? numero : null,
      falta: formNota.falta.trim() ? Number(formNota.falta) : null,
      ano: formNota.ano.trim() || null,
      semestre: formNota.semestre || null,
      cursou: formNota.cursou,
      dispensa: formNota.dispensa.trim() || null,
      cod_pro: formNota.cod_pro ?? null,
      cod_tur: formNota.cod_tur ?? null,
    }
    try {
      if (notaEditando) await api.put(`/notas/${notaEditando.id}`, corpo)
      else await api.post(`/notas/aluno/${codAlu}`, corpo)
      setFormNota(null)
      setNotaEditando(null)
      carregar()
      setMsg(notaEditando ? 'Lançamento atualizado.' : 'Nota lançada.')
    } catch (e) {
      setMsg(e.message)
    } finally {
      setSalvandoNota(false)
    }
  }

  async function excluirNota() {
    setSalvandoNota(true)
    try {
      await api.del(`/notas/${notaExcluindo.id}`)
      setNotaExcluindo(null)
      carregar()
      setMsg('Lançamento excluído.')
    } catch (e) {
      setMsg(e.message)
      setNotaExcluindo(null)
    } finally {
      setSalvandoNota(false)
    }
  }

  async function excluir() {
    setExcluindo(true)
    try {
      await api.del(`/alunos/${codAlu}`)
      navigate('/alunos')
    } catch (e) {
      setMsg(e.message)
      setConfirmarExclusao(false)
    } finally {
      setExcluindo(false)
    }
  }

  if (carregando && !aluno) return <SkeletonCards quantidade={3} altura={150} />
  if (erroCarga && !aluno) return (
    <Box>
      <LinkVoltar para="/alunos" rotulo="Voltar para Alunos" />
      <EstadoErro titulo="Não foi possível abrir este aluno" descricao={erroCarga} onTentarNovamente={carregar} />
    </Box>
  )

  const situacao = { P: 'Pré-cadastro', A: 'Em curso', I: 'Inativo', F: 'Formado', T: 'Trancado' }[aluno.status] || '—'
  const whatsapp = numeroWhatsApp(aluno.celular)
  const abrirDocumento = (path) => {
    setDocumentosAnchor(null)
    abrirArquivo(path).catch((e) => setMsg(e.message))
  }

  return (
    <Box>
      <LinkVoltar para="/alunos" rotulo="Voltar para Alunos" />

      {/* A régua sobe para fora da linha: com ela dentro do bloco de texto, o
          avatar centralizado contra um bloco que começa no topo formava um "L"
          (AUDITORIA_VISUAL.md H5). Agora avatar e nome partem do mesmo eixo. */}
      <Regua sx={{ mb: 2 }} />
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 3.5 }}>
        <Box sx={{ display: 'flex', gap: { xs: 2, md: 3 }, alignItems: 'flex-start', minWidth: 0 }}>
          <AvatarIniciais
            nome={aluno.nome}
            sx={{
              width: { xs: 56, md: 76 }, height: { xs: 56, md: 76 },
              flex: { xs: '0 0 56px', md: '0 0 76px' }, fontSize: { xs: TOV.type.titleSm, md: TOV.type.displaySm },
              borderRadius: { xs: TOV.radiusMd, md: TOV.radiusXl },
            }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h1" sx={{ fontSize: { xs: TOV.type.title, sm: TOV.type.displaySm, md: TOV.type.display }, overflowWrap: 'anywhere' }}>{aluno.nome}</Typography>
            <Box sx={{ mt: 1.5, display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
              <Box component="span" sx={{ px: 2, py: 0.5, bgcolor: TOV.ink, color: TOV.onDark, borderRadius: TOV.radiusFull, fontSize: TOV.type.bodySm, fontWeight: 600 }}>Matrícula {aluno.cod_alu}</Box>
              <PilulaStatus status={aluno.status} sx={{ fontSize: TOV.type.bodySm }} />
              {aluno.turma_nome && <Typography component="span" sx={{ fontSize: TOV.type.body, color: TOV.caption }}>{aluno.turma_nome}</Typography>}
            </Box>
          </Box>
        </Box>
        <Box
          sx={{
            display: 'flex', gap: 1.5, flexWrap: 'wrap', justifyContent: 'flex-end',
            width: { xs: '100%', md: 'auto' },
            // Largura inteira no celular: a 42% "Enviar mensagem" quebrava em
            // duas linhas ao lado de "WhatsApp" em uma.
            '& > button': { flex: { xs: '1 1 100%', sm: '0 0 auto' } },
          }}
        >
          <Button
            variant="contained"
            disabled={!whatsapp}
            startIcon={<ChatBubbleOutlineRoundedIcon />}
            onClick={() => navigate(`/whatsapp?aluno=${aluno.cod_alu}`)}
          >
            Enviar mensagem
          </Button>
          <Button
            variant="outlined"
            disabled={!whatsapp}
            startIcon={<WhatsAppIcon />}
            onClick={() => window.open(`https://wa.me/${whatsapp}`, '_blank', 'noopener,noreferrer')}
            sx={{ color: TOV.success, borderColor: TOV.success }}
          >
            WhatsApp
          </Button>
          <Button variant="outlined" startIcon={<EditIcon />} onClick={() => setEditando(true)}>Editar</Button>
          <Button
            variant="outlined"
            startIcon={<DescriptionIcon />}
            onClick={(e) => setDocumentosAnchor(e.currentTarget)}
            aria-haspopup="menu"
            aria-expanded={documentosAnchor ? 'true' : undefined}
          >
            Documentos
          </Button>
          <Menu anchorEl={documentosAnchor} open={!!documentosAnchor} onClose={() => setDocumentosAnchor(null)}>
            <MenuItem onClick={() => abrirDocumento(`/relatorios/boletim/${codAlu}`)}>Boletim</MenuItem>
            <MenuItem onClick={() => abrirDocumento(`/relatorios/historico/${codAlu}`)}>Histórico escolar</MenuItem>
            <MenuItem onClick={() => abrirDocumento(`/relatorios/ficha-aluno/${codAlu}`)}>Ficha cadastral</MenuItem>
          </Menu>
        </Box>
      </Box>

      <Tabs
        value={aba} onChange={(_, valor) => setAba(valor)}
        textColor="primary" indicatorColor="primary"
        variant="scrollable" allowScrollButtonsMobile
        sx={{ mb: 3, '& .MuiTab-root': { px: { xs: 1.5, sm: 2.5 } } }}
      >
        <Tab label="Cadastro e notas" />
        <Tab label="Financeiro" />
        <Tab label="Acesso ao portal" />
      </Tabs>

      {aba === 1 && <FinanceiroAlunoPainel codAlu={codAlu} />}
      {aba === 2 && <AcessoPortalAluno key={codAlu} codAlu={codAlu} />}

      {aba === 0 && (<>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 300px' }, gap: 2.5, mb: 2.5 }}>
      <Box sx={{ ...cardSx, p: { xs: '20px', md: '28px 32px' } }}>
          <Typography variant="h3" sx={{ fontSize: TOV.type.titleSm, mb: 3 }}>Dados cadastrais</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3,1fr)' }, gap: { xs: '16px', md: '24px' } }}>
            <Campo rotulo="Nascimento" valor={aluno.dat_nas ? formatarDataBr(aluno.dat_nas) : ''} />
            <Campo
              rotulo="CPF"
              valor={aluno.cpf ? (
                <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {mostrarCpf ? formatarCpfInput(aluno.cpf) : mascararCpf(aluno.cpf)}
                  </Box>
                  <Box
                    component="button" type="button"
                    aria-pressed={mostrarCpf}
                    aria-label={mostrarCpf ? 'Ocultar CPF completo' : 'Mostrar CPF completo'}
                    onClick={() => setMostrarCpf((valor) => !valor)}
                    sx={{
                      ...resetBotao, minHeight: 44, px: 0.5, mx: -0.5, my: -1.5,
                      display: 'inline-flex', alignItems: 'center',
                      fontSize: TOV.type.caption, fontWeight: 700, color: TOV.graphite,
                      textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: 3,
                      borderRadius: TOV.radiusXs,
                      '&:hover': { color: TOV.coral, textDecorationStyle: 'solid' },
                    }}
                  >
                    {mostrarCpf ? 'Ocultar' : 'Mostrar'}
                  </Box>
                </Box>
              ) : ''}
            />
            <Campo rotulo="RG" valor={aluno.rg} />
            <Campo rotulo="E-mail" valor={aluno.e_mail} />
            <Campo rotulo="Celular" valor={formatarTelefone(aluno.celular)} />
            <Campo rotulo="Telefone" valor={formatarTelefone(aluno.fone1)} />
            <Campo rotulo="Cidade" valor={`${aluno.cidade || ''}${aluno.uf ? ' — ' + aluno.uf : ''}`.trim()} />
            <Campo rotulo="Endereço" valor={`${aluno.endereco || ''}${aluno.bairro ? ' · ' + aluno.bairro : ''}`.trim()} />
            <Campo rotulo="CEP" valor={aluno.cep} />
            <Campo rotulo="Igreja" valor={aluno.igreja} />
            <Campo rotulo="Endereço da igreja" valor={aluno.local_igreja} />
            <Campo rotulo="Pastor" valor={aluno.nome_pastor} />
            <Campo rotulo="Profissão" valor={aluno.profissao} />
            <Campo rotulo="Escolaridade" valor={aluno.escolaridade} />
            <Campo rotulo="Turma de interesse" valor={aluno.turma_interesse} />
            <Campo rotulo="Curso anterior de Teologia" valor={aluno.cur_teologicos} />
            <Campo rotulo="Cônjuge participante" valor={aluno.nome_conjuge} />
          </Box>
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <CardResumo escuro rotulo="Média geral" valor={media != null ? media.toFixed(1).replace('.', ',') : '—'} />
          <CardResumo rotulo="Faltas acumuladas" valor={faltas} />
          <CardResumo offwhite rotulo="Situação" valor={situacao} corValor={TOV.graphite} />
        </Box>
      </Box>

      {/* Notas em cards — celular/tablet */}
      {!telaDesktop && <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 1.5, flexWrap: 'wrap' }}>
          <Typography variant="h3" sx={{ fontSize: TOV.type.titleSm }}>
            Notas <Box component="span" sx={{ color: TOV.caption, fontSize: TOV.type.body, fontWeight: 600 }}>· {notas.length} lançamentos</Box>
          </Typography>
          <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => abrirNota(null)}>
            Lançar nota
          </Button>
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {notas.length === 0 && (
            <CartaoLista sx={{ alignItems: 'center', color: TOV.caption, py: 4 }}>Nenhuma nota lançada.</CartaoLista>
          )}
          {notas.map((n) => (
            <CartaoLista key={n.id}>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Box sx={{ fontWeight: 700, fontSize: TOV.type.body, lineHeight: 1.3 }}>{n.materia_nome}</Box>
                  <Box sx={{ fontSize: TOV.type.bodySm, color: TOV.caption, fontWeight: 600, mt: 0.5 }}>
                    {n.ano || '—'}{n.semestre ? ` · ${n.semestre}º semestre` : ''}
                  </Box>
                </Box>
                <Box sx={{ textAlign: 'center', flexShrink: 0 }}>
                  <Box sx={{ fontFamily: TOV.fontHead, fontWeight: 700, fontSize: TOV.type.title, color: n.nota != null ? TOV.ink : TOV.caption }}>
                    {n.nota != null ? String(n.nota).replace('.', ',') : 'N/C'}
                  </Box>
                  <Box sx={{ fontSize: TOV.type.overline, color: TOV.caption, textTransform: 'uppercase', letterSpacing: '.08em' }}>nota</Box>
                </Box>
              </Box>
              <LinhaCartao rotulo="Faltas" valor={n.falta != null ? String(n.falta) : '—'} />
              <LinhaCartao rotulo="Cursou" valor={n.cursou === 'S' ? 'Sim' : n.cursou === 'N' ? 'Não' : (n.cursou || '—')} />
              <LinhaCartao rotulo="Dispensa" valor={n.dispensa} />
              <LinhaCartao rotulo="Professor" valor={n.professor_nome} />
              <Box sx={{ display: 'flex', gap: 2 }}>
                <Box component="button" type="button" onClick={() => abrirNota(n)} sx={acaoTabelaSx}>Editar</Box>
                <Box component="button" type="button" onClick={() => setNotaExcluindo(n)} sx={{ ...acaoTabelaSx, color: TOV.danger }}>Excluir</Box>
              </Box>
            </CartaoLista>
          ))}
        </Box>
      </Box>}

      {/* Tabela — desktop */}
      {telaDesktop && <TableContainer component={Box} sx={{ overflowX: 'auto' }}>
        <Box sx={{ p: '24px 28px 4px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
          <Typography variant="h3" sx={{ fontSize: TOV.type.titleSm }}>
            Notas <Box component="span" sx={{ color: TOV.caption, fontSize: TOV.type.body, fontWeight: 600 }}>· {notas.length} lançamentos</Box>
          </Typography>
          <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => abrirNota(null)}>
            Lançar nota
          </Button>
        </Box>
        <Table sx={{ mt: 1, minWidth: 760 }}>
          <TableHead>
            <TableRow>
              <TableCell>Matéria</TableCell>
              <TableCell>Nota</TableCell>
              <TableCell>Faltas</TableCell>
              <TableCell>Período</TableCell>
              <TableCell>Cursou</TableCell>
              <TableCell>Dispensa</TableCell>
              <TableCell>Professor</TableCell>
              <TableCell align="right">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {notas.length === 0 && (
              <TableRow><TableCell colSpan={8} sx={{ py: 4, textAlign: 'center', color: TOV.caption }}>Nenhuma nota lançada.</TableCell></TableRow>
            )}
            {notas.map((n) => (
              <TableRow key={n.id} hover>
                <TableCell sx={{ fontWeight: 600 }}>{n.materia_nome}</TableCell>
                <TableCell><Box component="span" sx={{ fontWeight: 700, color: n.nota != null ? TOV.ink : TOV.caption }}>{n.nota != null ? String(n.nota).replace('.', ',') : 'N/C'}</Box></TableCell>
                <TableCell sx={{ color: TOV.graphite }}>{n.falta ?? '—'}</TableCell>
                <TableCell sx={{ color: TOV.graphite }}>{n.ano || '—'}{n.semestre ? ` · ${n.semestre}º` : ''}</TableCell>
                <TableCell sx={{ color: TOV.graphite }}>{n.cursou === 'S' ? 'Sim' : n.cursou === 'N' ? 'Não' : (n.cursou || '—')}</TableCell>
                <TableCell sx={{ color: TOV.graphite }}>{n.dispensa || '—'}</TableCell>
                <TableCell sx={{ color: TOV.graphite }}>{n.professor_nome || '—'}</TableCell>
                <TableCell align="right">
                  <Box sx={{ display: 'inline-flex', gap: 2 }}>
                    <Box component="button" type="button" onClick={() => abrirNota(n)} sx={acaoTabelaSx}>Editar</Box>
                    <Box component="button" type="button" onClick={() => setNotaExcluindo(n)} sx={{ ...acaoTabelaSx, color: TOV.danger }}>Excluir</Box>
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>}

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
        <Button startIcon={<DeleteIcon />} color="error" onClick={() => setConfirmarExclusao(true)} sx={{ color: TOV.caption, '&:hover': { color: TOV.danger, bgcolor: 'transparent' } }}>
          Excluir aluno
        </Button>
      </Box>
      </>)}

      <Dialog open={!!formNota} onClose={salvandoNota ? undefined : () => setFormNota(null)} maxWidth="sm" fullWidth fullScreen={telaCheiaNota}>
        <TituloDialogo onFechar={salvandoNota ? undefined : () => setFormNota(null)}>
          {notaEditando ? 'Editar lançamento de nota' : 'Lançar nota avulsa'}
        </TituloDialogo>
        <DialogContent>
          {formNota && (
            <Grid container spacing={1.5} sx={{ mt: 0 }}>
              <Grid item xs={12}>
                <Alert severity="info">
                  A grade da turma é o caminho normal. Use este formulário para histórico de
                  outra instituição, correção de lançamento antigo e para registrar dispensa.
                </Alert>
              </Grid>
              <Grid item xs={12}>
                <Autocomplete
                  size="small" options={materiasNota}
                  value={materiasNota.find((m) => m.cod_mat === formNota.cod_mat) || null}
                  isOptionEqualToValue={(a, b) => a.cod_mat === b.cod_mat}
                  getOptionLabel={(m) => (m.NOME || '').trim()}
                  onChange={(_, v) => setFormNota({ ...formNota, cod_mat: v?.cod_mat ?? null })}
                  renderInput={(props) => <TextField {...props} label="Matéria" required />}
                  noOptionsText={materiasNota.length === 0 ? 'Carregando matérias…' : 'Nenhuma matéria'}
                />
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField size="small" fullWidth label="Nota" value={formNota.nota}
                  inputProps={{ inputMode: 'decimal' }}
                  helperText="0 a 10"
                  onChange={(e) => setFormNota({ ...formNota, nota: e.target.value })} />
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField size="small" fullWidth label="Faltas" value={formNota.falta}
                  inputProps={{ inputMode: 'numeric' }}
                  onChange={(e) => setFormNota({ ...formNota, falta: e.target.value.replace(/\D/g, '') })} />
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField size="small" fullWidth label="Ano" value={formNota.ano}
                  onChange={(e) => setFormNota({ ...formNota, ano: e.target.value })} />
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField select size="small" fullWidth label="Semestre" value={formNota.semestre}
                  onChange={(e) => setFormNota({ ...formNota, semestre: e.target.value })}>
                  <MenuItem value="">—</MenuItem>
                  <MenuItem value="1">1º</MenuItem>
                  <MenuItem value="2">2º</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField select size="small" fullWidth label="Cursou" value={formNota.cursou}
                  onChange={(e) => setFormNota({ ...formNota, cursou: e.target.value })}>
                  <MenuItem value="S">Sim</MenuItem>
                  <MenuItem value="N">Não</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={8}>
                <TextField size="small" fullWidth label="Dispensa" value={formNota.dispensa}
                  placeholder="Ex.: aproveitamento de estudos"
                  helperText="Preenchido, marca a matéria como dispensada no boletim."
                  onChange={(e) => setFormNota({ ...formNota, dispensa: e.target.value })} />
              </Grid>
            </Grid>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button variant="outlined" onClick={() => setFormNota(null)} disabled={salvandoNota}>Cancelar</Button>
          <Button variant="contained" onClick={salvarNota} disabled={!formNota?.cod_mat || salvandoNota}>
            {salvandoNota ? 'Salvando…' : notaEditando ? 'Salvar lançamento' : 'Lançar nota'}
          </Button>
        </DialogActions>
      </Dialog>

      <DialogoConfirmacao
        aberto={!!notaExcluindo}
        titulo="Excluir este lançamento?"
        descricao="A nota, a falta e a dispensa deste registro saem do histórico do aluno. Não há como desfazer."
        itens={notaExcluindo ? [{
          rotulo: notaExcluindo.materia_nome || 'Matéria',
          detalhe: notaExcluindo.nota != null ? String(notaExcluindo.nota).replace('.', ',') : 'sem nota',
        }] : undefined}
        rotuloConfirmar="Excluir lançamento"
        processando={salvandoNota}
        onConfirmar={excluirNota}
        onFechar={() => setNotaExcluindo(null)}
      />

      <DialogoConfirmacao
        aberto={confirmarExclusao}
        titulo="Excluir aluno"
        descricao={`Excluir o cadastro de ${aluno.nome}? A matrícula em turma será removida. Alunos com notas lançadas não podem ser excluídos: nesse caso, altere o status para inativo. Esta ação não pode ser desfeita.`}
        processando={excluindo}
        onConfirmar={excluir}
        onFechar={() => setConfirmarExclusao(false)}
      />

      <AlunoForm
        aberto={editando}
        aluno={aluno}
        aoFechar={() => setEditando(false)}
        aoSalvar={() => { setEditando(false); carregar() }}
      />
      <Snackbar open={!!msg} autoHideDuration={6000} onClose={() => setMsg('')}>
        <Alert severity="error" onClose={() => setMsg('')}>{msg}</Alert>
      </Snackbar>
    </Box>
  )
}
