import unittest
from datetime import date, datetime
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import (
    Aluno,
    AluTurma,
    Aula,
    DocTurma,
    Materia,
    Presenca,
    Professor,
    Turma,
)
from app.routers import presencas, turmas
from app.routers.notas import grade_por_vinculo
from tests import SEM_LOGIN, criar_engine_de_teste


class PresencasTest(unittest.TestCase):
    def setUp(self):
        self.engine = criar_engine_de_teste()
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, expire_on_commit=False)()
        self.turma = Turma(nome="Teologia — Noturno", curso="Teologia")
        self.ana = Aluno(nome="Ana Souza")
        self.bruno = Aluno(nome="Bruno Lima")
        self.db.add_all([self.turma, self.ana, self.bruno])
        self.db.flush()
        self.db.add_all([
            AluTurma(cod_tur=self.turma.cod_tur, cod_alu=self.ana.cod_alu, status="A"),
            AluTurma(cod_tur=self.turma.cod_tur, cod_alu=self.bruno.cod_alu, status="A"),
        ])
        self.db.commit()
        self.hoje = date(2026, 8, 2)
        self.agora = datetime(2026, 8, 2, 22, 15)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def abrir(self):
        with (
            patch.object(presencas, "_hoje_local", return_value=self.hoje),
            patch.object(presencas, "_agora_utc", return_value=self.agora),
        ):
            return presencas.abrir_chamada(self.turma.cod_tur, db=self.db, user=SEM_LOGIN)

    def test_abertura_cria_retrato_dos_matriculados(self):
        chamada = self.abrir()

        self.assertEqual(chamada["status"], "ABERTA")
        self.assertEqual(chamada["total"], 2)
        self.assertEqual(chamada["presentes"], 0)
        self.assertEqual([item["nome"] for item in chamada["alunos"]], ["Ana Souza", "Bruno Lima"])

    def test_trancados_saem_da_lista_e_da_chamada_aberta(self):
        chamada = self.abrir()
        cod_tur = self.turma.cod_tur
        with patch.object(presencas, "_hoje_local", return_value=self.hoje):
            presencas.marcar_presenca(
                chamada["token"], presencas.MarcarPresencaInput(cod_alu=self.bruno.cod_alu),
                db=self.db,
            )
            self.ana.status = "T"
            vinculo_bruno = self.db.scalar(select(AluTurma).where(AluTurma.cod_alu == self.bruno.cod_alu))
            vinculo_bruno.status = " trancado "
            self.db.commit()

            self.assertEqual(turmas.alunos_da_turma(cod_tur, self.db), [])
            self.assertEqual(turmas.obter(cod_tur, self.db)["qtd_alunos"], 0)
            self.assertEqual(turmas.listar(self.db)[0]["qtd_alunos"], 0)
            self.assertEqual(presencas.obter_chamada_publica(chamada["token"], self.db)["alunos"], [])
            resumo, = presencas.listar_chamadas(cod_tur, limite=30, db=self.db, user=SEM_LOGIN)
            self.assertEqual(resumo["total"], 0)
            with self.assertRaises(HTTPException) as erro:
                presencas.marcar_presenca(
                    chamada["token"], presencas.MarcarPresencaInput(cod_alu=self.ana.cod_alu), db=self.db,
                )
            self.assertEqual(erro.exception.status_code, 404)

        encerrada = presencas.encerrar_chamada(cod_tur, chamada["id"], db=self.db, user=SEM_LOGIN)
        self.assertEqual(encerrada["presentes"], 1)
        self.assertEqual(encerrada["ausentes"], 0)
        self.assertEqual(encerrada["alunos"][0]["cod_alu"], self.bruno.cod_alu)
        self.assertEqual(self.abrir()["total"], 0)

    def test_duplicatas_legadas_na_matricula_e_na_chamada(self):
        if self.engine.dialect.name != "sqlite":
            self.skipTest("Simulação das tabelas SQLite sem as restrições atuais")

        self.db.execute(text("ALTER TABLE aluturma RENAME TO aluturma_original"))
        self.db.execute(text("""
            CREATE TABLE aluturma (id INTEGER PRIMARY KEY, cod_tur INTEGER, item INTEGER,
                                   cod_alu INTEGER, status VARCHAR(10))
        """))
        self.db.execute(text("INSERT INTO aluturma SELECT * FROM aluturma_original"))
        self.db.add(AluTurma(cod_tur=self.turma.cod_tur, cod_alu=self.ana.cod_alu, status="A"))
        self.bruno.nome = self.ana.nome  # Dois alunos distintos podem ter o mesmo nome.
        self.db.commit()

        cod_tur = self.turma.cod_tur
        ids = [self.ana.cod_alu, self.bruno.cod_alu]
        self.assertEqual([aluno["cod_alu"] for aluno in turmas.alunos_da_turma(cod_tur, self.db)], ids)
        self.assertEqual(turmas.listar(self.db)[0]["qtd_alunos"], 2)
        chamada = self.abrir()
        self.assertEqual(chamada["total"], 2)

        self.db.execute(text("ALTER TABLE presencas RENAME TO presencas_original"))
        self.db.execute(text("""
            CREATE TABLE presencas (id INTEGER PRIMARY KEY, chamada_id INTEGER, cod_alu INTEGER,
                                    nome_aluno VARCHAR(150), registrado_em DATETIME,
                                    origem_ip VARCHAR(45), origem_agente VARCHAR(255))
        """))
        self.db.execute(text("INSERT INTO presencas SELECT * FROM presencas_original"))
        self.db.add(Presenca(chamada_id=chamada["id"], cod_alu=self.ana.cod_alu,
                            nome_aluno=self.ana.nome, registrado_em=self.agora))
        self.db.commit()

        with patch.object(presencas, "_hoje_local", return_value=self.hoje):
            detalhe = presencas.obter_chamada_publica(chamada["token"], db=self.db)
            self.assertEqual([aluno["cod_alu"] for aluno in detalhe["alunos"]], ids)
            self.assertEqual(detalhe["presentes"], 1)
            registrada = presencas.marcar_presenca(
                chamada["token"], presencas.MarcarPresencaInput(cod_alu=self.ana.cod_alu), db=self.db,
            )
            self.assertEqual(registrada["registrado_em"], f"{self.agora.isoformat()}Z")
        resumo, = presencas.listar_chamadas(cod_tur, limite=30, db=self.db, user=SEM_LOGIN)
        self.assertEqual((resumo["total"], resumo["presentes"], resumo["ausentes"]), (2, 1, 1))

    def test_aluno_marca_uma_unica_vez(self):
        chamada = self.abrir()
        with (
            patch.object(presencas, "_hoje_local", return_value=self.hoje),
            patch.object(presencas, "_agora_utc", return_value=self.agora),
        ):
            primeira = presencas.marcar_presenca(
                chamada["token"],
                presencas.MarcarPresencaInput(cod_alu=self.ana.cod_alu),
                db=self.db,
            )
            repetida = presencas.marcar_presenca(
                chamada["token"],
                presencas.MarcarPresencaInput(cod_alu=self.ana.cod_alu),
                db=self.db,
            )

        self.assertTrue(primeira["ok"])
        self.assertEqual(primeira["registrado_em"], repetida["registrado_em"])
        self.assertEqual(
            self.db.query(Presenca).filter(Presenca.registrado_em.is_not(None)).count(),
            1,
        )

    def test_chamada_encerrada_recusa_novas_presencas(self):
        chamada = self.abrir()
        with patch.object(presencas, "_agora_utc", return_value=self.agora):
            presencas.encerrar_chamada(
                self.turma.cod_tur, chamada["id"], db=self.db, user=SEM_LOGIN
            )

        with (
            patch.object(presencas, "_hoje_local", return_value=self.hoje),
            self.assertRaises(HTTPException) as erro,
        ):
            presencas.obter_chamada_publica(chamada["token"], db=self.db)

        self.assertEqual(erro.exception.status_code, 410)

    def test_reabrir_no_mesmo_dia_preserva_presencas_e_inclui_novo_aluno(self):
        primeira = self.abrir()
        carla = Aluno(nome="Carla Reis")
        self.db.add(carla)
        self.db.flush()
        self.db.add(AluTurma(cod_tur=self.turma.cod_tur, cod_alu=carla.cod_alu, status="A"))
        self.db.commit()

        segunda = self.abrir()

        self.assertEqual(segunda["id"], primeira["id"])
        self.assertEqual(segunda["token"], primeira["token"])
        self.assertEqual(segunda["total"], 3)

    def test_faltas_sao_calculadas_por_aula_e_vinculo_academico(self):
        professor = Professor(nome="Docente")
        materia = Materia(NOME="Introdução")
        self.db.add_all([professor, materia])
        self.db.flush()
        vinculo = DocTurma(
            cod_tur=self.turma.cod_tur,
            cod_mat=materia.cod_mat,
            cod_pro=professor.cod_pro,
            Ano="2026",
            semestre="2",
        )
        self.db.add(vinculo)
        self.db.flush()
        aula = Aula(docturma_id=vinculo.id, data=self.hoje, status="AGENDADA")
        self.db.add(aula)
        self.db.commit()

        with (
            patch.object(presencas, "_hoje_local", return_value=self.hoje),
            patch.object(presencas, "_agora_utc", return_value=self.agora),
        ):
            chamada = presencas.abrir_chamada(
                self.turma.cod_tur,
                presencas.AbrirChamadaInput(aula_id=aula.id),
                db=self.db,
                user=SEM_LOGIN,
            )
            presencas.marcar_presenca(
                chamada["token"],
                presencas.MarcarPresencaInput(cod_alu=self.ana.cod_alu),
                db=self.db,
            )
            presencas.encerrar_chamada(
                self.turma.cod_tur,
                chamada["id"],
                db=self.db,
                user=SEM_LOGIN,
            )

        grade = grade_por_vinculo(vinculo.id, db=self.db, user=SEM_LOGIN)
        faltas = {item["cod_alu"]: item["falta"] for item in grade["alunos"]}
        self.assertEqual(faltas[self.ana.cod_alu], 0)
        self.assertEqual(faltas[self.bruno.cod_alu], 1)
        self.assertEqual(aula.status, "REALIZADA")


if __name__ == "__main__":
    unittest.main()
