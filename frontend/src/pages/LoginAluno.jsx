import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Box, Button, IconButton, InputAdornment, Stack, TextField, Typography } from '@mui/material'
import Visibility from '@mui/icons-material/Visibility'
import VisibilityOff from '@mui/icons-material/VisibilityOff'
import { getTokenAluno, postPublico, setSessionAluno } from '../api'
import { formatarCpfInput } from '../formatters'
import { SeloTov } from '../Marca'
import { TOV } from '../theme'
import { Regua, Superficie } from '../ui'

export default function LoginAluno({ ativacao = false }) {
  const [cpf, setCpf] = useState('')
  const [codigo, setCodigo] = useState('')
  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [visivel, setVisivel] = useState(false)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const navigate = useNavigate()
  const { search, state } = useLocation()
  const expirada = new URLSearchParams(search).get('sessao') === 'expirada'
  if (getTokenAluno() && !ativacao) return <Navigate to="/aluno" replace />

  async function enviar(event) {
    event.preventDefault()
    setErro('')
    const digitos = cpf.replace(/\D/g, '')
    if (digitos.length !== 11) {
      setErro('Informe os 11 dígitos do CPF.')
      return
    }
    if (ativacao && senha !== confirmacao) {
      setErro('As senhas precisam ser iguais.')
      return
    }
    setEnviando(true)
    try {
      const dados = ativacao ? { cpf: digitos, senha, codigo: codigo.trim() } : { cpf: digitos, senha }
      const resposta = await postPublico(`/auth-aluno/${ativacao ? 'ativar' : 'login'}`, dados)
      setSessionAluno(resposta.token)
      if (resposta.senha_inicial) sessionStorage.setItem('tov_senha_inicial', '1')
      else sessionStorage.removeItem('tov_senha_inicial')
      const retorno = state?.retorno
      const destino = ['/aluno/notas', '/aluno/pagamentos', '/aluno/calendario'].includes(retorno) ? retorno : '/aluno'
      navigate(destino, { replace: true })
    } catch (e) {
      setErro(e.message === 'Erro 429' ? 'Muitas tentativas. Aguarde alguns instantes e tente novamente.' : e.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Box component="main" sx={{ minHeight: '100vh', display: { md: 'grid' }, gridTemplateColumns: '2fr 3fr', bgcolor: TOV.canvas }}>
      <Box sx={{ bgcolor: TOV.graphite, color: TOV.onDark, p: { xs: 3, md: 6 }, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <SeloTov tamanho={44} />
          <Typography sx={{ fontFamily: TOV.fontHead, fontSize: TOV.type.titleSm, fontWeight: 700 }}>Centro TOV</Typography>
        </Stack>
        <Regua sx={{ mt: { xs: 2.5, md: 6 }, mb: 2 }} />
        <Typography component="h1" variant="h1" sx={{ color: TOV.onDark, fontSize: { xs: TOV.type.titleLg, md: TOV.type.display } }}>
          Portal do aluno
        </Typography>
        <Typography sx={{ mt: 1, color: TOV.onDarkBody }}>Cadastro, pagamentos, notas e calendário da sua turma.</Typography>
      </Box>
      <Box sx={{ display: 'grid', placeItems: 'center', p: { xs: 2, sm: 4 } }}>
        <Superficie component="form" onSubmit={enviar} variante="raised" sx={{ width: '100%', maxWidth: 460, p: { xs: 2.5, sm: 4 } }}>
          <Stack spacing={2.5}>
            <Box>
              <Typography component="h2" variant="h2" sx={{ fontSize: TOV.type.titleLg }}>{ativacao ? 'Cadastrar senha' : 'Entrar no portal'}</Typography>
              <Typography sx={{ color: TOV.caption, mt: 1 }}>
                {ativacao ? 'Use o código individual recebido da secretaria para recuperar o acesso.' : 'Informe seu CPF e sua senha. No primeiro acesso, use sua data de nascimento no formato DDMMAAAA, sem barras.'}
              </Typography>
            </Box>
            {erro && <Alert severity="error">{erro}</Alert>}
            {expirada && !erro && <Alert severity="warning">Sua sessão terminou. Entre novamente para continuar.</Alert>}
            <TextField label="CPF" value={cpf} required autoComplete="username" inputProps={{ inputMode: 'numeric' }} onChange={(e) => setCpf(formatarCpfInput(e.target.value))} />
            {ativacao && (
              <TextField label="Código da secretaria" value={codigo} required autoComplete="off" inputProps={{ maxLength: 64, autoCapitalize: 'none', spellCheck: false }} onChange={(e) => setCodigo(e.target.value)} />
            )}
            <TextField
              label={ativacao ? 'Nova senha' : 'Senha'} value={senha} required type={visivel ? 'text' : 'password'}
              autoComplete={ativacao ? 'new-password' : 'current-password'}
              helperText={ativacao ? 'Use pelo menos 10 caracteres e uma senha diferente do CPF.' : undefined}
              inputProps={{ minLength: ativacao ? 10 : undefined, maxLength: 72 }}
              onChange={(e) => setSenha(e.target.value)}
              InputProps={{ endAdornment: <InputAdornment position="end">
                <IconButton onClick={() => setVisivel((atual) => !atual)} aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'} edge="end">
                  {visivel ? <VisibilityOff /> : <Visibility />}
                </IconButton>
              </InputAdornment> }}
            />
            {ativacao && <TextField label="Confirmar nova senha" value={confirmacao} required type="password" autoComplete="new-password" inputProps={{ maxLength: 72 }} onChange={(e) => setConfirmacao(e.target.value)} />}
            <Button type="submit" variant="contained" size="large" disabled={enviando}>
              {enviando ? 'Aguarde…' : ativacao ? 'Cadastrar e entrar' : 'Entrar'}
            </Button>
            <Button component={Link} state={state} to={ativacao ? '/aluno/login' : '/aluno/ativar'}>
              {ativacao ? 'Já tenho senha' : 'Recuperar senha'}
            </Button>
            <Typography sx={{ color: TOV.caption, fontSize: TOV.type.bodySm, textAlign: 'center' }}>
              {ativacao ? 'Precisa de um código? Solicite à secretaria.' : 'Após entrar com a senha inicial, troque-a por uma senha pessoal.'}
            </Typography>
          </Stack>
        </Superficie>
      </Box>
    </Box>
  )
}
