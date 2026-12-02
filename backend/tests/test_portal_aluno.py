from datetime import date, timedelta
from io import BytesIO

import pytest
from openpyxl import load_workbook
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import AcessoPortalAluno, AluNota, Aluno, Aula, Cobranca, DocTurma, Materia, Pagamento, Turma, Usuario
from app.security import criar_token
from app.tempo import agora_utc

CPF = "529.982.247-25"
SENHA = "senha-do-portal"
EMISSAO = "/alunos/1/acesso-portal"


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def portal(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'portal.db'}")
    sessao = sessionmaker(bind=engine)
    Base.metadata.create_all(engine)
    with sessao.begin() as db:
        db.add_all([
            Usuario(user="secretaria", perfil="SECRETARIA", senha_hash=""),
            Usuario(user="financeiro", perfil="FINANCEIRO", senha_hash=""),
            Usuario(user="1", perfil="ADMIN", senha_hash=""),
            Aluno(cod_alu=1, nome="Ana", cpf=f" {CPF} ", cod_tur=10, status="A"),
            Aluno(cod_alu=2, nome="Bruno", cpf="111.444.777-35", cod_tur=20),
            Turma(cod_tur=10, nome="Turma A"),
            Turma(cod_tur=20, nome="Turma B"),
            Materia(cod_mat=30, NOME="Teologia"),
            Materia(cod_mat=31, NOME="História"),
            DocTurma(id=40, cod_tur=10, cod_mat=30),
            DocTurma(id=41, cod_tur=20, cod_mat=31),
            Aula(docturma_id=40, data=date(2026, 12, 3), observacao="Interna"),
            Aula(docturma_id=41, data=date(2026, 12, 4)),
            AluNota(cod_alu=1, cod_mat=30, docturma_id=40, nota=0, falta=2),
            AluNota(cod_alu=2, cod_mat=31, docturma_id=41, nota=10),
            Cobranca(id=50, cod_alu=1, tipo="AVULSA", descricao="Ana", valor=100, vencimento=date(2026, 12, 1), observacao="Interna"),
            Cobranca(id=51, cod_alu=2, tipo="AVULSA", descricao="Bruno", valor=900, vencimento=date(2026, 12, 1)),
            Pagamento(cobranca_id=50, valor=50, data_pagamento=date(2026, 11, 30), observacao="Interna"),
        ])

    def get_db_teste():
        with sessao() as db:
            yield db

    app.dependency_overrides[get_db] = get_db_teste
    try:
        yield TestClient(app), sessao
    finally:
        del app.dependency_overrides[get_db]
        engine.dispose()


def emitir(cliente):
    resposta = cliente.post(EMISSAO, headers=bearer(criar_token("secretaria")))
    assert resposta.status_code == 200, resposta.text
    assert resposta.headers["Cache-Control"] == "no-store"
    return resposta.json()["codigo"]


def ativar(cliente, codigo, cpf=CPF, senha=SENHA):
    return cliente.post("/auth-aluno/ativar", json={"cpf": cpf, "codigo": codigo, "senha": senha})


def test_primeiro_acesso_por_nascimento_e_troca_de_senha(portal):
    cliente, sessao = portal
    with sessao.begin() as db:
        db.get(Aluno, 1).dat_nas = date(2000, 2, 1)
    dados = {"cpf": CPF, "senha": "01022000"}
    entrada = cliente.post('/auth-aluno/login', json=dados)
    assert entrada.status_code == 200
    assert entrada.json()['senha_inicial'] is True
    token = entrada.json()['token']
    troca = {'senha_atual': '01022000', 'nova_senha': 'senha-pessoal-123'}
    assert cliente.post('/portal-aluno/senha', headers=bearer(token), json={**troca, 'senha_atual': 'errada'}).status_code == 400
    alterada = cliente.post('/portal-aluno/senha', headers=bearer(token), json=troca)
    assert alterada.status_code == 200
    assert cliente.get('/portal-aluno/cadastro', headers=bearer(token)).status_code == 401
    assert cliente.post('/auth-aluno/login', json=dados).status_code == 401
    assert cliente.post('/auth-aluno/login', json={**dados, 'senha': troca['nova_senha']}).json()['senha_inicial'] is False


def test_exportar_todos_alunos_ativos(portal):
    cliente, sessao = portal
    with sessao.begin() as db:
        db.add_all([Aluno(cod_alu=100 + i, nome=f'Aluno {i:03}', status='A') for i in range(105)])
        db.add(Aluno(cod_alu=300, nome='=1+1', status='A'))
        db.get(Aluno, 2).status = 'I'
    assert cliente.get('/alunos/exportar-ativos').status_code == 401
    resposta = cliente.get('/alunos/exportar-ativos', headers=bearer(criar_token('secretaria')))
    assert resposta.status_code == 200
    assert 'alunos-ativos.xlsx' in resposta.headers['content-disposition']
    folha = load_workbook(BytesIO(resposta.content)).active
    linhas = list(folha.values)
    assert len(linhas) == 108  # cabeçalho e 107 alunos ativos
    assert all(linha[1] != 'Bruno' for linha in linhas)
    celula = next(c for c in folha['B'] if c.value == '=1+1')
    assert celula.data_type == 's'


def test_ativacao_reuso_e_redefinicao(portal):
    cliente, sessao = portal
    dados = {"cpf": "52998224725", "senha": SENHA}
    assert cliente.post("/auth-aluno/login", json=dados).status_code == 401
    codigo = emitir(cliente)
    assert ativar(cliente, codigo, cpf="11144477735").status_code == 400
    assert ativar(cliente, codigo, senha="curta").status_code == 400
    assert ativar(cliente, codigo, senha="á" * 37).status_code == 400
    criado = ativar(cliente, codigo)
    assert criado.status_code == 200, criado.text
    assert ativar(cliente, codigo).status_code == 400
    with sessao() as db:
        acesso = db.get(AcessoPortalAluno, 1)
        assert acesso.codigo_hash is None
        assert acesso.senha_hash != SENHA
    entrada = cliente.post("/auth-aluno/login", json=dados)
    assert entrada.status_code == 200, entrada.text
    novo_codigo = emitir(cliente)
    assert cliente.get("/portal-aluno/cadastro", headers=bearer(entrada.json()["token"])).status_code == 401
    assert cliente.post("/auth-aluno/login", json=dados).status_code == 401
    assert ativar(cliente, novo_codigo, senha="nova-senha-do-portal").status_code == 200
    assert cliente.post("/auth-aluno/login", json=dados).status_code == 401


def test_codigo_expirado_e_cpf_duplicado(portal):
    cliente, sessao = portal
    codigo = emitir(cliente)
    with sessao.begin() as db:
        db.get(AcessoPortalAluno, 1).expira_em = agora_utc() - timedelta(seconds=1)
    assert ativar(cliente, codigo).status_code == 400
    with sessao.begin() as db:
        db.get(Aluno, 2).cpf = "52998224725"
    assert cliente.post(EMISSAO, headers=bearer(criar_token("secretaria"))).status_code == 409


def test_portal_limita_dados_ao_aluno_e_a_sua_turma(portal):
    cliente, sessao = portal
    assert cliente.get("/portal-aluno/cadastro").status_code == 401
    assert cliente.get("/portal-aluno/cadastro", headers=bearer(criar_token("secretaria"))).status_code == 401
    assert cliente.post(EMISSAO, headers=bearer(criar_token("financeiro"))).status_code == 403
    token = ativar(cliente, emitir(cliente)).json()["token"]
    cabecalhos = bearer(token)
    # Existe até um usuário interno com nome igual ao identificador do aluno.
    assert cliente.get("/alunos", headers=cabecalhos).status_code == 401
    assert cliente.post(EMISSAO, headers=cabecalhos).status_code == 401

    cadastro = cliente.get("/portal-aluno/cadastro?cod_alu=2", headers=cabecalhos)
    assert cadastro.json()["nome"] == "Ana"
    assert cadastro.json()["cpf_final"] == "25"
    assert CPF not in cadastro.text
    assert cadastro.headers["Cache-Control"] == "no-store"

    notas = cliente.get("/portal-aluno/notas?cod_alu=2", headers=cabecalhos).json()["notas"]
    assert [(n["materia_nome"], n["nota"], n["falta"]) for n in notas] == [("Teologia", 0.0, 2)]
    financeiro = cliente.get("/portal-aluno/financeiro?cod_alu=2", headers=cabecalhos).json()
    assert financeiro["resumo"]["em_aberto"] == 50.0
    cobranca, = financeiro["cobrancas"]
    assert cobranca["descricao"] == "Ana"
    assert "observacao" not in cobranca and "observacao" not in cobranca["pagamentos"][0]

    periodo = "inicio=2026-12-01&fim=2026-12-31&cod_tur=20"
    caminho = f"/portal-aluno/calendario?{periodo}"
    agenda = cliente.get(caminho, headers=cabecalhos).json()
    aula, = agenda["aulas"]
    assert aula["cod_tur"] == 10
    assert "observacao" not in aula
    with sessao.begin() as db:
        db.get(Aluno, 1).cod_tur = None
    assert cliente.get(caminho, headers=cabecalhos).json() == {"turma": None, "aulas": []}
    with sessao.begin() as db:
        db.get(Aluno, 1).cpf = "12345678901"
    assert cliente.get("/portal-aluno/cadastro", headers=cabecalhos).status_code == 401
