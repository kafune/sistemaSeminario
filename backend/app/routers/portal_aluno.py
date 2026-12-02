import re
import secrets
from datetime import date, timedelta, timezone
from hashlib import sha256
from uuid import uuid4

import jwt
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import AcessoPortalAluno, Aluno, Turma
from ..security import ALGORITHM, gerar_hash, usuario_atual, verificar_senha
from ..services import auditoria, financeiro
from ..tempo import agora_utc
from .calendario import listar_agenda_da_turma
from .notas import listar_notas_aluno


def nao_armazenar(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


auth_router = APIRouter(prefix="/auth-aluno", dependencies=[Depends(nao_armazenar)])
router = APIRouter(prefix="/portal-aluno", dependencies=[Depends(nao_armazenar)])
admin_router = APIRouter(prefix="/alunos", dependencies=[Depends(nao_armazenar)])

_AUDIENCIA = "portal-aluno"
_BEARER = HTTPBearer(auto_error=False)
_SEPARADORES_CPF = ".- \t\r\n"
_HASH_INEXISTENTE = gerar_hash(secrets.token_urlsafe(24))


class LoginAluno(BaseModel):
    cpf: str = Field(max_length=32)
    senha: str = Field(max_length=72)


class AtivacaoAluno(LoginAluno):
    codigo: str = Field(max_length=64)


class AlterarSenhaAluno(BaseModel):
    senha_atual: str = Field(max_length=72)
    nova_senha: str = Field(max_length=72)


def _cpf(valor: str | None) -> str | None:
    digitos = (valor or "").translate(str.maketrans("", "", _SEPARADORES_CPF))
    return digitos if re.fullmatch(r"[0-9]{11}", digitos) else None


def _aluno_por_cpf(db: Session, cpf: str | None) -> Aluno | None:
    if cpf is None:
        return None
    valor = Aluno.cpf
    for separador in _SEPARADORES_CPF:
        valor = func.replace(valor, separador, "")
    alunos = db.scalars(select(Aluno).where(valor == cpf).limit(2)).all()
    return alunos[0] if len(alunos) == 1 else None


def _hash_codigo(codigo: str) -> str:
    return sha256(codigo.strip().encode()).hexdigest()


def _sessao(acesso: AcessoPortalAluno) -> dict:
    payload = {
        "sub": str(acesso.cod_alu),
        "aud": _AUDIENCIA,
        "jti": acesso.versao,
        "exp": agora_utc().replace(tzinfo=timezone.utc) + timedelta(minutes=settings.token_expire_minutes),
    }
    return {"token": jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)}


def _acesso_por_cpf(db: Session, cpf: str | None) -> AcessoPortalAluno | None:
    aluno = _aluno_por_cpf(db, cpf)
    acesso = db.get(AcessoPortalAluno, aluno.cod_alu) if aluno else None
    return acesso if acesso and acesso.cpf == cpf else None


@auth_router.post("/login")
def entrar(dados: LoginAluno, db: Session = Depends(get_db)):
    cpf = _cpf(dados.cpf)
    aluno = _aluno_por_cpf(db, cpf)
    acesso = db.get(AcessoPortalAluno, aluno.cod_alu) if aluno else None
    if acesso and acesso.cpf != cpf:
        acesso = None
    senha_hash = acesso.senha_hash if acesso else None
    nascimento = aluno.dat_nas.strftime('%d%m%Y') if aluno and aluno.dat_nas else None
    if not senha_hash and aluno and nascimento and dados.senha == nascimento:
        # Serializa a criação para que dois primeiros acessos não sobrescrevam uma senha nova.
        db.scalar(select(Aluno).where(Aluno.cod_alu == aluno.cod_alu).with_for_update())
        db.expire_all()
        acesso = db.get(AcessoPortalAluno, aluno.cod_alu)
        if not acesso:
            acesso = AcessoPortalAluno(cod_alu=aluno.cod_alu, cpf=cpf, versao=uuid4().hex)
            db.add(acesso)
        if acesso.cpf == cpf and not acesso.senha_hash:
            acesso.senha_hash = gerar_hash(nascimento)
            acesso.codigo_hash = None
            acesso.expira_em = None
            acesso.versao = uuid4().hex
            db.commit()
        senha_hash = acesso.senha_hash if acesso.cpf == cpf else None
    senha_valida = len(dados.senha.encode()) <= 72 and verificar_senha(
        dados.senha, senha_hash or _HASH_INEXISTENTE
    )
    if not senha_hash or not senha_valida:
        raise HTTPException(401, "CPF ou senha inválidos. Confira seus dados ou procure a secretaria.")
    return {**_sessao(acesso), "senha_inicial": bool(nascimento and dados.senha == nascimento)}


@auth_router.post("/ativar")
def cadastrar_senha(dados: AtivacaoAluno, db: Session = Depends(get_db)):
    cpf = _cpf(dados.cpf)
    if len(dados.senha.strip()) < 10 or (cpf is not None and _cpf(dados.senha) == cpf):
        raise HTTPException(400, "Use uma senha de pelo menos 10 caracteres, diferente do CPF.")
    if len(dados.senha.encode()) > 72:
        raise HTTPException(400, "A senha ficou muito longa. Reduza a quantidade de caracteres.")
    acesso = _acesso_por_cpf(db, cpf)
    codigo_hash = _hash_codigo(dados.codigo)
    erro = HTTPException(400, "CPF ou código inválido ou expirado. Solicite um novo código à secretaria.")
    if not acesso or not secrets.compare_digest(acesso.codigo_hash or "", codigo_hash):
        raise erro
    if not acesso.expira_em or acesso.expira_em <= agora_utc():
        raise erro

    senha_hash = gerar_hash(dados.senha)
    resultado = db.execute(
        update(AcessoPortalAluno)
        .where(
            AcessoPortalAluno.cod_alu == acesso.cod_alu,
            AcessoPortalAluno.codigo_hash == codigo_hash,
            AcessoPortalAluno.expira_em > agora_utc(),
        )
        .values(senha_hash=senha_hash, codigo_hash=None, expira_em=None)
        .execution_options(synchronize_session=False)
    )
    if resultado.rowcount != 1:
        raise erro
    sessao = _sessao(acesso)
    db.commit()
    return sessao


def aluno_atual(
    credencial: HTTPAuthorizationCredentials | None = Depends(_BEARER),
    db: Session = Depends(get_db),
) -> Aluno:
    erro = HTTPException(401, "Sessão inválida ou expirada. Entre novamente no portal.")
    if credencial is None:
        raise erro
    try:
        payload = jwt.decode(
            credencial.credentials, settings.secret_key, algorithms=[ALGORITHM],
            audience=_AUDIENCIA, options={"require": ["sub", "exp", "jti", "aud"]},
        )
        cod_alu = int(payload["sub"])
    except (jwt.PyJWTError, ValueError, TypeError):
        raise erro from None
    acesso = db.get(AcessoPortalAluno, cod_alu)
    aluno = db.get(Aluno, cod_alu) if acesso and acesso.senha_hash and acesso.versao == payload["jti"] else None
    if not aluno or _cpf(aluno.cpf) != acesso.cpf:
        raise erro
    return aluno


@router.post('/senha')
def alterar_senha(dados: AlterarSenhaAluno, aluno: Aluno = Depends(aluno_atual), db: Session = Depends(get_db)):
    acesso = db.get(AcessoPortalAluno, aluno.cod_alu)
    if len(dados.senha_atual.encode()) > 72 or not verificar_senha(dados.senha_atual, acesso.senha_hash):
        raise HTTPException(400, 'Senha atual incorreta.')
    nascimento = aluno.dat_nas.strftime('%d%m%Y') if aluno.dat_nas else None
    if (len(dados.nova_senha.strip()) < 10 or len(dados.nova_senha.encode()) > 72
            or _cpf(dados.nova_senha) == _cpf(aluno.cpf) or dados.nova_senha == nascimento):
        raise HTTPException(400, 'Use uma senha de pelo menos 10 caracteres, diferente do CPF e da data de nascimento.')
    acesso.senha_hash = gerar_hash(dados.nova_senha)
    acesso.versao = uuid4().hex
    db.commit()
    return _sessao(acesso)


@admin_router.get("/{cod_alu}/acesso-portal")
def situacao_acesso(cod_alu: int, db: Session = Depends(get_db)):
    aluno = db.get(Aluno, cod_alu)
    if aluno is None:
        raise HTTPException(404, "Aluno não encontrado")
    acesso = db.get(AcessoPortalAluno, cod_alu)
    if acesso and acesso.cpf == _cpf(aluno.cpf):
        if acesso.senha_hash:
            return {"situacao": "ATIVO"}
        if acesso.expira_em and acesso.expira_em > agora_utc():
            return {"situacao": "PENDENTE", "expira_em": acesso.expira_em}
    return {"situacao": "SEM_ACESSO"}


@admin_router.post("/{cod_alu}/acesso-portal")
def emitir_codigo(cod_alu: int, db: Session = Depends(get_db), usuario: str = Depends(usuario_atual)):
    aluno = db.scalar(select(Aluno).where(Aluno.cod_alu == cod_alu).with_for_update())
    if aluno is None:
        raise HTTPException(404, "Aluno não encontrado")
    cpf = _cpf(aluno.cpf)
    if cpf is None or _aluno_por_cpf(db, cpf) is None:
        raise HTTPException(409, "Corrija o CPF no cadastro. O portal exige 11 dígitos e um único cadastro por CPF.")

    codigo = secrets.token_urlsafe(24)
    expira_em = agora_utc() + timedelta(hours=48)
    valores = {
        "cpf": cpf,
        "senha_hash": None,
        "codigo_hash": _hash_codigo(codigo),
        "expira_em": expira_em,
        "versao": uuid4().hex,
    }
    resultado = db.execute(
        update(AcessoPortalAluno).where(AcessoPortalAluno.cod_alu == cod_alu).values(**valores)
    )
    if resultado.rowcount == 0:
        db.add(AcessoPortalAluno(cod_alu=cod_alu, **valores))
    auditoria.registrar(db, usuario=usuario, acao="EMITIR_CODIGO_PORTAL", entidade="aluno", entidade_id=cod_alu)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "O acesso foi alterado em outra sessão. Atualize a página e tente novamente.") from None
    return {"codigo": codigo, "expira_em": expira_em}


@router.get("/cadastro")
def cadastro(aluno: Aluno = Depends(aluno_atual), db: Session = Depends(get_db)):
    turma = db.get(Turma, aluno.cod_tur) if aluno.cod_tur is not None else None
    campos = ("cod_alu", "nome", "status", "dat_cad", "dat_nas", "e_mail", "celular", "cidade", "uf")
    return {
        **{campo: getattr(aluno, campo) for campo in campos},
        "cpf_final": _cpf(aluno.cpf)[-2:],
        "turma": {"nome": turma.nome, "curso": turma.curso, "horario": turma.horario} if turma else None,
    }


@router.get("/notas")
def notas(aluno: Aluno = Depends(aluno_atual), db: Session = Depends(get_db)):
    return {"notas": listar_notas_aluno(db, aluno.cod_alu)}


@router.get("/financeiro")
def pagamentos(aluno: Aluno = Depends(aluno_atual), db: Session = Depends(get_db)):
    extrato = financeiro.extrato_aluno(db, aluno.cod_alu)
    cobrancas = extrato["cobrancas"]
    for item in cobrancas:
        item.pop("observacao", None)
        for pagamento in item["pagamentos"]:
            pagamento.pop("observacao", None)
    return {campo: extrato[campo] for campo in ("aluno", "resumo", "cobrancas", "pagamento", "atualizado_em")}


@router.get("/calendario")
def calendario(inicio: date, fim: date, aluno: Aluno = Depends(aluno_atual), db: Session = Depends(get_db)):
    if aluno.cod_tur is None:
        return {"turma": None, "aulas": []}
    turma = db.get(Turma, aluno.cod_tur)
    return listar_agenda_da_turma(db, turma, inicio, fim) if turma else {"turma": None, "aulas": []}
