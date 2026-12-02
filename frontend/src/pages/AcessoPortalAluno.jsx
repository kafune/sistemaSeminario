import { useEffect, useState } from 'react'
import { Alert, Button, Stack, TextField, Typography } from '@mui/material'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { api } from '../api'
import { formatarDataHora } from '../formatters'
import { TOV } from '../theme'
import { DialogoConfirmacao, SkeletonCards, StatusBadge, Superficie } from '../ui'

export default function AcessoPortalAluno({ codAlu }) {
  const caminho = `/alunos/${codAlu}/acesso-portal`
  const [acesso, setAcesso] = useState(null)
  const [codigo, setCodigo] = useState('')
  const [erro, setErro] = useState('')
  const [tentativa, setTentativa] = useState(0)
  const [copiado, setCopiado] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const [emitindo, setEmitindo] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    api.get(caminho, { signal: controller.signal })
      .then((dados) => { if (!controller.signal.aborted) setAcesso(dados) })
      .catch((e) => { if (!controller.signal.aborted) setErro(e.message) })
    return () => controller.abort()
  }, [caminho, tentativa])

  async function emitir() {
    setErro('')
    setEmitindo(true)
    try {
      const dados = await api.post(caminho, {})
      setAcesso({ situacao: 'PENDENTE', expira_em: dados.expira_em })
      setCodigo(dados.codigo)
      setCopiado(false)
    } catch (e) {
      setErro(e.message)
    } finally {
      setEmitindo(false)
      setConfirmar(false)
    }
  }

  async function copiar() {
    const url = new URL('/aluno/ativar', window.location.origin)
    const texto = `Para cadastrar sua senha no Portal do aluno do Centro TOV, acesse ${url.href} e informe seu CPF e este código individual:\n${codigo}\nO código é válido até ${formatarDataHora(acesso.expira_em)}.`
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
    } catch {
      setErro('Selecione e copie o código abaixo para compartilhar com o aluno.')
    }
  }

  if (!acesso) {
    if (!erro) return <SkeletonCards quantidade={1} altura={144} />
    return <Alert severity="error" action={<Button onClick={() => { setErro(''); setTentativa((n) => n + 1) }}>Tentar novamente</Button>}>{erro}</Alert>
  }

  const ativo = acesso.situacao === 'ATIVO'
  const pendente = acesso.situacao === 'PENDENTE'
  const rotulo = ativo ? 'Redefinir acesso' : pendente ? 'Gerar novo código' : 'Gerar código de acesso'

  return (
    <Superficie sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack spacing={2} alignItems="flex-start">
        <Typography variant="h2" sx={{ fontSize: TOV.type.titleLg }}>Acesso do aluno</Typography>
        <StatusBadge tom={ativo ? 'success' : pendente ? 'warning' : 'muted'} dot>
          {ativo ? 'Acesso ativo' : pendente ? 'Aguardando cadastro da senha' : 'Sem acesso ativo'}
        </StatusBadge>
        <Typography>No primeiro acesso, o aluno entra com CPF e data de nascimento (DDMMAAAA) e deve trocar a senha. Para recuperar uma senha já alterada, gere um código individual válido por 48 horas.</Typography>
        {pendente && <Typography color="text.secondary">Código válido até {formatarDataHora(acesso.expira_em)}.</Typography>}
        {erro && <Alert severity="error">{erro}</Alert>}
        <Button variant="contained" disabled={emitindo} onClick={() => ativo || pendente ? setConfirmar(true) : emitir()}>{rotulo}</Button>
        {codigo && (
          <Stack spacing={1.5} sx={{ width: '100%', maxWidth: 460 }}>
            <Alert severity="info">Envie o código diretamente ao aluno após confirmar a identidade dele.</Alert>
            <TextField label="Código individual" value={codigo} InputProps={{ readOnly: true }} onFocus={(e) => e.target.select()} fullWidth />
            <Button variant="outlined" onClick={copiar} startIcon={<ContentCopyIcon />}>
              {copiado ? 'Instruções copiadas' : 'Copiar código e instruções'}
            </Button>
          </Stack>
        )}
      </Stack>
      <DialogoConfirmacao
        aberto={confirmar}
        titulo={rotulo}
        descricao={ativo ? 'A senha atual e as sessões abertas serão encerradas imediatamente.' : 'O código anterior perderá a validade imediatamente.'}
        rotuloConfirmar="Gerar código"
        processando={emitindo}
        onConfirmar={emitir}
        onFechar={() => setConfirmar(false)}
      />
    </Superficie>
  )
}
