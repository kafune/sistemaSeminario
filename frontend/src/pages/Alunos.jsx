import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Alert, Box, Button, InputAdornment, Menu, Pagination, Snackbar, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography, IconButton,
  MenuItem, Tooltip,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import DownloadIcon from '@mui/icons-material/Download'
import CloseIcon from '@mui/icons-material/Close'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { api, abrirArquivo, baixarArquivo } from '../api'
import { TOV } from '../theme'
import {
  BarraFiltros, CabecalhoPagina, CartaoLista, EstadoErro, EstadoVazio, GrupoSegmentado,
  LinhaCartao, LinhasSkeleton, PilulaStatus, SeletorDensidade, SkeletonCards,
  resetBotao, useDensidade, usePreferencia, useTelaDesktop,
} from '../ui'
import AlunoForm from './AlunoForm'
import ImportarAlunosDialog from './ImportarAlunosDialog'

const OPCOES_POR_PAGINA = [25, 50, 100]
// Um só eixo de recorte da lista: situação cadastral mais a fila de trabalho
// "sem turma", que o painel linka. Valores viajam na URL.
const RECORTES = [
  { rotulo: 'Todos', valor: '' },
  { rotulo: 'Pré-cadastros', valor: 'P' },
  { rotulo: 'Ativos', valor: 'A' },
  { rotulo: 'Inativos', valor: 'I' },
  { rotulo: 'Formados', valor: 'F' },
  { rotulo: 'Trancados', valor: 'T' },
  { rotulo: 'Sem turma', valor: 'sem_turma' },
]
const ORDENACOES = [
  { rotulo: 'Nome (A–Z)', valor: 'nome_asc' },
  { rotulo: 'Nome (Z–A)', valor: 'nome_desc' },
  { rotulo: 'Mais recentes', valor: 'recentes' },
  { rotulo: 'Mais antigos', valor: 'antigos' },
]

export default function Alunos() {
  // O painel manda para cá com o filtro na URL (`?status=P`, `?sem_turma=1`):
  // a fila de trabalho abre já filtrada, e o link continua compartilhável.
  const [parametros, setParametros] = useSearchParams()
  const status = parametros.get('status') || ''
  const semTurma = parametros.get('sem_turma') === '1'
  const recorte = semTurma ? 'sem_turma' : status
  const [busca, setBusca] = useState('')
  const [buscaAtiva, setBuscaAtiva] = useState('')
  const [ordenacao, setOrdenacao] = useState('nome_asc')
  const [dados, setDados] = useState({ total: 0, itens: [] })
  const [carregando, setCarregando] = useState(true)
  const [pagina, setPagina] = usePreferencia('alunos.pagina', 1)
  const [porPagina, setPorPagina] = usePreferencia('alunos.porPagina', 50)
  const [densidade, setDensidade] = useDensidade()
  const [formAberto, setFormAberto] = useState(false)
  const [importacaoAberta, setImportacaoAberta] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [versaoLista, setVersaoLista] = useState(0)
  const [erro, setErro] = useState('')
  // Falha da própria lista: vira `EstadoErro` no corpo, não estado vazio.
  const [erroCarga, setErroCarga] = useState('')
  const [menuLinha, setMenuLinha] = useState(null)
  const navigate = useNavigate()
  const telaDesktop = useTelaDesktop()

  useEffect(() => {
    const controller = new AbortController()
    let ativo = true
    setCarregando(true)
    setErroCarga('')
    const filtroStatus = status ? `&status=${status}` : ''
    const filtroSemTurma = semTurma ? '&sem_turma=true' : ''
    api
      .get(`/alunos?busca=${encodeURIComponent(buscaAtiva)}${filtroStatus}${filtroSemTurma}&ordenacao=${ordenacao}&pagina=${pagina}&por_pagina=${porPagina}`, { signal: controller.signal })
      .then((resposta) => { if (ativo) setDados(resposta) })
      .catch((e) => {
        if (ativo && e.name !== 'AbortError') {
          setErroCarga(e.message)
          setDados({ total: 0, itens: [] })
        }
      })
      .finally(() => { if (ativo) setCarregando(false) })
    return () => {
      ativo = false
      controller.abort()
    }
  }, [buscaAtiva, status, semTurma, ordenacao, pagina, porPagina, versaoLista])

  // A primeira execução apenas registra a busca inicial: a página lembrada
  // da sessão anterior não pode ser descartada no carregamento.
  const primeiraBusca = useRef(true)
  useEffect(() => {
    if (primeiraBusca.current) {
      primeiraBusca.current = false
      return undefined
    }
    const temporizador = window.setTimeout(() => {
      setPagina(1)
      setBuscaAtiva(busca)
    }, 350)
    return () => window.clearTimeout(temporizador)
  }, [busca, setPagina])

  // Menos registros no filtro do que a página lembrada exige: volta ao começo.
  const totalPaginas = Math.max(1, Math.ceil(dados.total / porPagina))
  useEffect(() => {
    if (!carregando && pagina > totalPaginas) setPagina(1)
  }, [carregando, pagina, totalPaginas, setPagina])

  const escolherRecorte = useCallback((valor) => {
    const proximos = new URLSearchParams(parametros)
    proximos.delete('status')
    proximos.delete('sem_turma')
    // "Sem turma" só faz sentido sobre quem está ativo no cadastro.
    if (valor === 'sem_turma') {
      proximos.set('sem_turma', '1')
      proximos.set('status', 'A')
    } else if (valor) {
      proximos.set('status', valor)
    }
    setParametros(proximos, { replace: true })
    setPagina(1)
  }, [parametros, setParametros, setPagina])

  const temFiltro = Boolean(recorte) || Boolean(buscaAtiva) || ordenacao !== 'nome_asc'

  const limparFiltros = useCallback(() => {
    setBusca('')
    setBuscaAtiva('')
    setOrdenacao('nome_asc')
    setParametros(new URLSearchParams(), { replace: true })
    setPagina(1)
  }, [setParametros, setPagina])

  const recarregarLista = useCallback(() => {
    setPagina(1)
    setVersaoLista((versao) => versao + 1)
  }, [])

  const tentarNovamente = useCallback(() => setVersaoLista((versao) => versao + 1), [])

  // Enquanto a lista não chegou, nenhum número: zero é um dado, não um esqueleto.
  const aguardando = carregando && dados.itens.length === 0

  function pesquisar(e) {
    e.preventDefault()
    setPagina(1)
    setBuscaAtiva(busca)
  }

  const inicio = dados.total === 0 ? 0 : (pagina - 1) * porPagina + 1
  const fim = Math.min(pagina * porPagina, dados.total)
  const alunoDoMenu = menuLinha?.aluno

  const barraTabela = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mb: 1.5 }}>
      <Typography sx={{ fontSize: TOV.type.body, color: TOV.caption, fontVariantNumeric: 'tabular-nums' }}>
        {aguardando ? 'Carregando…' : erroCarga ? '' : dados.total === 0 ? 'Nenhum registro' : `Mostrando ${inicio}–${fim} de ${dados.total}`}
      </Typography>
      {totalPaginas > 1 && (
        <Pagination
          size="small" count={totalPaginas} page={Math.min(pagina, totalPaginas)}
          onChange={(_, p) => setPagina(p)} shape="rounded" siblingCount={0}
        />
      )}
      <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <TextField
          select size="small" value={porPagina}
          onChange={(e) => { setPorPagina(Number(e.target.value)); setPagina(1) }}
          inputProps={{ 'aria-label': 'Registros por página' }}
          sx={{ width: 168, flexShrink: 0 }}
        >
          {OPCOES_POR_PAGINA.map((opcao) => (
            <MenuItem key={opcao} value={opcao}>{opcao} por página</MenuItem>
          ))}
        </TextField>
      </Box>
    </Box>
  )

  const acoes = (
    <>
      <Button variant="outlined" startIcon={<DownloadIcon />} disabled={exportando} onClick={async () => {
        setExportando(true)
        try { await baixarArquivo('/alunos/exportar-ativos', 'alunos-ativos.xlsx') }
        catch (e) { setErro(e.message) }
        finally { setExportando(false) }
      }}>
        {exportando ? 'Exportando…' : 'Exportar ativos'}
      </Button>
      <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportacaoAberta(true)}>
        Importar
      </Button>
      <Button variant="contained" startIcon={<AddIcon />} onClick={() => setFormAberto(true)}>
        Novo aluno
      </Button>
    </>
  )

  return (
    <Box>
      <CabecalhoPagina
        variante="operacional"
        titulo="Alunos"
        metadados={aguardando ? 'Carregando…' : erroCarga ? undefined : `${dados.total} ${dados.total === 1 ? 'registro' : 'registros'}`}
        acoes={acoes}
      />

      <BarraFiltros sx={{ alignItems: { sm: 'center' }, mb: 2 }}>
        <Box component="form" onSubmit={pesquisar} sx={{ flex: { xs: '1 1 100%', md: '1 1 280px' }, minWidth: 0 }}>
          <TextField
            size="small" fullWidth placeholder="Buscar por nome ou matrícula" value={busca}
            onChange={(e) => setBusca(e.target.value)}
            inputProps={{ enterKeyHint: 'search', 'aria-label': 'Buscar por nome ou matrícula' }}
            InputProps={{
              startAdornment: (<InputAdornment position="start"><SearchIcon sx={{ fontSize: TOV.type.titleSm, color: TOV.caption }} /></InputAdornment>),
              endAdornment: busca ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label="Limpar busca" onClick={() => setBusca('')}>
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            }}
          />
        </Box>
        <GrupoSegmentado
          rotulo="Recorte da lista"
          opcoes={RECORTES}
          valor={recorte}
          onChange={escolherRecorte}
        />
        <TextField
          select size="small" label="Ordenar por" value={ordenacao}
          onChange={(e) => { setOrdenacao(e.target.value); setPagina(1) }}
          sx={{ width: { xs: '100%', sm: 190 }, flexShrink: 0 }}
          inputProps={{ 'aria-label': 'Ordenar alunos' }}
        >
          {ORDENACOES.map((opcao) => (
            <MenuItem key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</MenuItem>
          ))}
        </TextField>
        {telaDesktop && <SeletorDensidade valor={densidade} onChange={setDensidade} />}
        {temFiltro && (
          <Button
            variant="text"
            onClick={limparFiltros}
            // Coral fica com a ação primária da tela; limpar filtro é utilitário.
            sx={{ flexShrink: 0, color: TOV.caption, '&:hover': { color: TOV.ink, bgcolor: TOV.graphiteTint } }}
          >
            Limpar filtros
          </Button>
        )}
      </BarraFiltros>

      {barraTabela}

      {/* Lista em cards — celular */}
      {!telaDesktop && <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {carregando && dados.itens.length === 0 && (
          <SkeletonCards quantidade={4} altura={112} colunas="1fr" />
        )}
        {!carregando && erroCarga && (
          <EstadoErro titulo="Não foi possível carregar os alunos" descricao={erroCarga} onTentarNovamente={tentarNovamente} />
        )}
        {!carregando && !erroCarga && dados.itens.length === 0 && (
          <CartaoLista><EstadoVazio compacto titulo="Nenhum aluno encontrado" descricao="Ajuste a busca ou os filtros para ver outros registros." /></CartaoLista>
        )}
        {dados.itens.map((a) => (
          <CartaoLista key={a.cod_alu} onClick={() => navigate(`/alunos/${a.cod_alu}`)}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ fontWeight: 700, fontSize: TOV.type.bodyLg, lineHeight: 1.3 }}>{a.nome}</Box>
                <Box sx={{ fontSize: TOV.type.bodySm, color: TOV.caption, fontWeight: 600, mt: 0.5 }}>Matrícula {a.cod_alu}</Box>
              </Box>
              <PilulaStatus status={a.status} sx={{ flexShrink: 0 }} />
            </Box>
            <LinhaCartao rotulo="Celular" valor={a.celular || a.fone1} />
          </CartaoLista>
        ))}
      </Box>}

      {/* Tabela — tablet e desktop */}
      {telaDesktop && <TableContainer component={Box} data-densidade={densidade} sx={{ overflowX: 'auto' }}>
        <Table sx={{ minWidth: 760 }}>
          <TableHead>
            <TableRow>
              {/* A largura vai para o nome, que é longo e variável; matrícula,
                  telefone e situação têm tamanho conhecido e param de empurrar
                  o nome para quatro linhas (AUDITORIA_VISUAL.md H4). */}
              <TableCell align="right" sx={{ width: 96 }}>Matrícula</TableCell>
              <TableCell sx={{ minWidth: 220 }}>Nome</TableCell>
              <TableCell sx={{ width: 148 }}>Telefone</TableCell>
              <TableCell sx={{ width: 148 }}>Celular</TableCell>
              <TableCell sx={{ width: 128 }}>Situação</TableCell>
              <TableCell align="right" sx={{ width: 108 }}>Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {carregando && dados.itens.length === 0 && (
              <LinhasSkeleton colunas={6} />
            )}
            {!carregando && erroCarga && (
              <TableRow><TableCell colSpan={6} sx={{ p: 2 }}><EstadoErro titulo="Não foi possível carregar os alunos" descricao={erroCarga} onTentarNovamente={tentarNovamente} /></TableCell></TableRow>
            )}
            {!carregando && !erroCarga && dados.itens.length === 0 && (
              <TableRow><TableCell colSpan={6} sx={{ p: 0 }}><EstadoVazio titulo="Nenhum aluno encontrado" descricao="Ajuste a busca ou os filtros para ver outros registros." /></TableCell></TableRow>
            )}
            {dados.itens.map((a) => (
              <TableRow key={a.cod_alu} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/alunos/${a.cod_alu}`)}>
                <TableCell align="right" sx={{ color: TOV.caption, fontWeight: 600 }}>{a.cod_alu}</TableCell>
                <TableCell>
                  {/* O clique na linha é atalho de mouse; o nome é o controle de
                      verdade, alcançável por Tab e por leitor de tela. */}
                  <Box
                    component="button" type="button"
                    aria-label={`Abrir ficha de ${a.nome}`}
                    onClick={(e) => { e.stopPropagation(); navigate(`/alunos/${a.cod_alu}`) }}
                    sx={{ ...resetBotao, fontWeight: 600, color: TOV.ink, textAlign: 'left', '&:hover': { color: TOV.coral } }}
                  >
                    {a.nome}
                  </Box>
                </TableCell>
                <TableCell sx={{ color: TOV.graphite }}>{a.fone1 || '—'}</TableCell>
                <TableCell sx={{ color: TOV.graphite }}>{a.celular || '—'}</TableCell>
                <TableCell><PilulaStatus status={a.status} /></TableCell>
                <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                  <Box sx={{ display: 'inline-flex', gap: 0.5, alignItems: 'center' }}>
                    <Tooltip title="Boletim em PDF">
                      <IconButton
                        aria-label={`Boletim em PDF de ${a.nome}`}
                        sx={{ color: TOV.caption, '&:hover': { color: TOV.coral } }}
                        onClick={() => abrirArquivo(`/relatorios/boletim/${a.cod_alu}`).catch((e) => setErro(e.message))}
                      >
                        <PictureAsPdfOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <IconButton
                      aria-label={`Mais ações para ${a.nome}`}
                      aria-haspopup="menu"
                      sx={{ color: TOV.caption, '&:hover': { color: TOV.coral } }}
                      onClick={(e) => setMenuLinha({ ancora: e.currentTarget, aluno: a })}
                    >
                      <MoreHorizIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>}

      {totalPaginas > 1 && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
          <Pagination
            count={totalPaginas} page={Math.min(pagina, totalPaginas)}
            onChange={(_, p) => { setPagina(p); window.scrollTo({ top: 0 }) }}
            shape="rounded" siblingCount={0}
          />
        </Box>
      )}

      <Menu
        anchorEl={menuLinha?.ancora}
        open={!!menuLinha}
        onClose={() => setMenuLinha(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-label': `Ações de ${alunoDoMenu?.nome || 'aluno'}` }}
      >
        <MenuItem onClick={() => { setMenuLinha(null); navigate(`/alunos/${alunoDoMenu.cod_alu}`) }}>
          <OpenInNewIcon fontSize="small" sx={{ mr: 1.5, color: TOV.caption }} />
          Abrir ficha
        </MenuItem>
        <MenuItem
          disabled={!alunoDoMenu?.celular}
          onClick={() => { setMenuLinha(null); navigate(`/whatsapp?aluno=${alunoDoMenu.cod_alu}`) }}
        >
          <WhatsAppIcon fontSize="small" sx={{ mr: 1.5, color: TOV.caption }} />
          Conversa no WhatsApp
        </MenuItem>
      </Menu>

      <ImportarAlunosDialog
        aberto={importacaoAberta}
        aoFechar={() => setImportacaoAberta(false)}
        aoImportar={recarregarLista}
      />
      <AlunoForm
        aberto={formAberto}
        aoFechar={() => setFormAberto(false)}
        aoSalvar={(novo) => { setFormAberto(false); navigate(`/alunos/${novo.cod_alu}`) }}
      />
      <Snackbar open={!!erro} autoHideDuration={6000} onClose={() => setErro('')}>
        <Alert severity="error" onClose={() => setErro('')}>{erro}</Alert>
      </Snackbar>
    </Box>
  )
}
