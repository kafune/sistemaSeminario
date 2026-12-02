const BASE = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '/api')
const MENSAGEM_SEM_CONEXAO = 'Não foi possível falar com o servidor. Verifique a conexão e tente novamente.'

/**
 * `fetch` só rejeita quando a rede falha, e rejeita com o TypeError técnico
 * do navegador ("Failed to fetch"). Esse texto não é para o usuário final.
 */
async function buscar(url, init) {
  try {
    return await fetch(url, init)
  } catch (erro) {
    if (erro?.name === 'AbortError') throw erro
    throw new Error(MENSAGEM_SEM_CONEXAO)
  }
}

/** Revoga o blob depois de o navegador ter iniciado o download. */
function liberarUrlDepois(url) {
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
const GET_CACHE = new Map()
const GET_EM_ANDAMENTO = new Map()
let GERACAO_CACHE = 0

function limparCacheGet() {
  GERACAO_CACHE += 1
  GET_CACHE.clear()
  GET_EM_ANDAMENTO.clear()
}

export function getToken() {
  return localStorage.getItem('tov_token')
}

export function setSession(token, user, perfil = 'ADMIN') {
  limparCacheGet()
  localStorage.setItem('tov_token', token)
  localStorage.setItem('tov_user', user)
  localStorage.setItem('tov_perfil', perfil)
}

export function clearSession() {
  limparCacheGet()
  localStorage.removeItem('tov_token')
  localStorage.removeItem('tov_user')
  localStorage.removeItem('tov_perfil')
}

export function getUser() {
  return localStorage.getItem('tov_user')
}

export function getPerfil() {
  return localStorage.getItem('tov_perfil') || 'ADMIN'
}

function redirecionarSessaoExpirada() {
  const retorno = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (retorno.startsWith('/') && !retorno.startsWith('//') && retorno !== '/login') {
    sessionStorage.setItem('tov_retorno_login', retorno)
  }
  clearSession()
  window.location.assign('/login?sessao=expirada')
}

function verificarSessao(res) {
  if (res.status !== 401) return
  redirecionarSessaoExpirada()
  throw new Error('Sessão expirada')
}

async function request(method, path, body, options = {}) {
  const headers = { 'Content-Type': 'application/json' }
  const token = options.aluno ? getTokenAluno() : getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await buscar(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: options.signal,
    cache: options.aluno ? 'no-store' : undefined,
  })
  if (res.status === 401 && options.aluno) {
    if (token && getTokenAluno() === token) {
      clearSessionAluno()
      window.location.replace('/aluno/login?sessao=expirada')
    }
    throw new Error('Entre novamente no Portal do aluno.')
  }
  if (res.status === 401 && !path.startsWith('/auth/login')) {
    verificarSessao(res)
  }
  if (!res.ok) {
    let msg = `Erro ${res.status}`
    try {
      const data = await res.json()
      if (typeof data.detail === 'string') msg = data.detail
      else if (data.detail) msg = JSON.stringify(data.detail)
    } catch { /* resposta sem corpo JSON */ }
    throw new Error(msg)
  }
  const resposta = await res.json()
  if (method !== 'GET') limparCacheGet()
  return resposta
}

async function getCached(path, { ttlMs = 5 * 60_000 } = {}) {
  const agora = Date.now()
  const geracao = GERACAO_CACHE
  const existente = GET_CACHE.get(path)
  if (existente && existente.expiraEm > agora) return existente.valor
  if (GET_EM_ANDAMENTO.has(path)) return GET_EM_ANDAMENTO.get(path)

  const requisicao = request('GET', path)
    .then((valor) => {
      if (geracao === GERACAO_CACHE) {
        GET_CACHE.set(path, { valor, expiraEm: Date.now() + ttlMs })
      }
      return valor
    })
    .finally(() => {
      if (GET_EM_ANDAMENTO.get(path) === requisicao) GET_EM_ANDAMENTO.delete(path)
    })
  GET_EM_ANDAMENTO.set(path, requisicao)
  return requisicao
}

export const api = {
  get: (path, options) => request('GET', path, undefined, options),
  getCached,
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  del: (path) => request('DELETE', path),
}

export function getTokenAluno() {
  return sessionStorage.getItem('tov_token_aluno')
}

export function setSessionAluno(token) {
  sessionStorage.setItem('tov_token_aluno', token)
}

export function clearSessionAluno() {
  sessionStorage.removeItem('tov_token_aluno')
  sessionStorage.removeItem('tov_senha_inicial')
}

export function getAluno(path, options) {
  return request('GET', `/portal-aluno${path}`, undefined, { ...options, aluno: true })
}

export function postAluno(path, body) {
  return request('POST', `/portal-aluno${path}`, body, { aluno: true })
}

/** Envia um arquivo (FormData) e baixa a resposta (ZIP) no navegador. */
export async function enviarArquivoEBaixar(path, arquivo, nomeDownload) {
  const fd = new FormData()
  fd.append('arquivo', arquivo)
  const res = await buscar(BASE + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken()}` },
    body: fd,
  })
  verificarSessao(res)
  if (!res.ok) {
    let msg = `Erro ${res.status}`
    try { msg = (await res.json()).detail || msg } catch { /* ignora */ }
    throw new Error(msg)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeDownload
  a.click()
  liberarUrlDepois(url)
}

/** Abre um PDF/ZIP autenticado em nova aba (baixa como blob para levar o token). */
export async function abrirArquivo(path) {
  // A aba é criada durante o clique; abri-la somente depois do fetch pode ser
  // interpretado pelo navegador como popup assíncrono e ser bloqueado.
  const novaAba = window.open('about:blank', '_blank')
  if (novaAba) {
    novaAba.opener = null
    novaAba.document.title = 'Preparando documento…'
  }
  try {
    const res = await buscar(BASE + path, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    verificarSessao(res)
    if (!res.ok) {
      let msg = `Erro ${res.status}`
      try { msg = (await res.json()).detail || msg } catch { /* ignora */ }
      throw new Error(msg)
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    if (novaAba) novaAba.location.replace(url)
    else {
      const a = document.createElement('a')
      a.href = url
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.click()
    }
    liberarUrlDepois(url)
  } catch (erro) {
    novaAba?.close()
    throw erro
  }
}

/** Baixa um arquivo autenticado preservando o nome sugerido pela API. */
export async function baixarArquivo(path, nomePadrao = 'arquivo') {
  const res = await buscar(BASE + path, {
    headers: { Authorization: `Bearer ${getToken()}` },
  })
  verificarSessao(res)
  if (!res.ok) {
    let msg = `Erro ${res.status}`
    try { msg = (await res.json()).detail || msg } catch { /* ignora */ }
    throw new Error(msg)
  }
  const blob = await res.blob()
  const disposicao = res.headers.get('Content-Disposition') || ''
  const nome = disposicao.match(/filename="?([^"]+)"?/i)?.[1] || nomePadrao
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  liberarUrlDepois(url)
}

/** GET público: não exige sessão e nunca redireciona para o login. */
export async function getPublico(path, { signal } = {}) {
  const res = await buscar(BASE + path, { signal })
  if (!res.ok) {
    let msg = `Erro ${res.status}`
    try { msg = (await res.json()).detail || msg } catch { /* ignora */ }
    throw new Error(msg)
  }
  return res.json()
}

/** POST público: usado por formulários acessados por convite. */
export async function postPublico(path, body) {
  const res = await buscar(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let msg = `Erro ${res.status}`
    try {
      const data = await res.json()
      if (typeof data.detail === 'string') msg = data.detail
      else if (data.detail) msg = JSON.stringify(data.detail)
    } catch { /* ignora */ }
    throw new Error(msg)
  }
  return res.json()
}

/** Envia um arquivo autenticado e devolve a resposta JSON. */
export async function enviarArquivoJson(path, arquivo, campos = {}) {
  const fd = new FormData()
  fd.append('arquivo', arquivo)
  Object.entries(campos).forEach(([campo, valor]) => {
    if (valor !== undefined && valor !== null && valor !== '') fd.append(campo, String(valor))
  })
  const res = await buscar(BASE + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken()}` },
    body: fd,
  })
  if (res.status === 401) verificarSessao(res)
  if (!res.ok) {
    let msg = `Erro ${res.status}`
    try { msg = (await res.json()).detail || msg } catch { /* ignora */ }
    throw new Error(msg)
  }
  return res.json()
}
