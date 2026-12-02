from fastapi import HTTPException
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from ..models import Aluno, AluTurma, Turma


def _status_em(coluna, valores):
    return func.upper(func.trim(func.coalesce(coluna, ""))).in_(valores)


_TRANCADO = ("T", "TRANCADO", "TRANCADA")


def aluno_trancado_na_turma(cod_alu, cod_tur):
    return or_(
        select(Aluno.cod_alu).where(Aluno.cod_alu == cod_alu, _status_em(Aluno.status, _TRANCADO)).exists(),
        select(AluTurma.id).where(
            AluTurma.cod_alu == cod_alu,
            AluTurma.cod_tur == cod_tur,
            _status_em(AluTurma.status, _TRANCADO),
        ).exists(),
    )


def matriculas_para_lista(cod_tur: int | None = None, *, excluir_inativos: bool = False):
    """Um vínculo por turma e aluno, inclusive em bancos legados com duplicatas."""
    consulta = (
        select(AluTurma.cod_tur, AluTurma.cod_alu, func.min(AluTurma.id).label("id"))
        .join(Aluno, Aluno.cod_alu == AluTurma.cod_alu)
        .where(~_status_em(Aluno.status, _TRANCADO))
        .group_by(AluTurma.cod_tur, AluTurma.cod_alu)
        .having(func.max(case((_status_em(AluTurma.status, _TRANCADO), 1), else_=0)) == 0)
    )
    if cod_tur is not None:
        consulta = consulta.where(AluTurma.cod_tur == cod_tur)
    if excluir_inativos:
        consulta = consulta.where(~_status_em(AluTurma.status, ("I", "INATIVO")))
    return consulta.subquery()


def selecionar_alunos_da_turma(cod_tur: int, *colunas, excluir_inativos: bool = False):
    matriculas = matriculas_para_lista(cod_tur, excluir_inativos=excluir_inativos)
    return (
        select(*colunas)
        .select_from(Aluno)
        .join(matriculas, matriculas.c.cod_alu == Aluno.cod_alu)
        .order_by(Aluno.nome, Aluno.cod_alu)
    )


def atualizar_contagem_turma(db: Session, cod_tur: int) -> None:
    """Mantém o contador legado alinhado à tabela canônica de matrículas."""
    turma = db.get(Turma, cod_tur)
    if turma:
        turma.qtalu = db.scalar(
            select(func.count(func.distinct(AluTurma.cod_alu)))
            .select_from(AluTurma)
            .where(AluTurma.cod_tur == cod_tur)
        ) or 0


def sincronizar_matricula(
    db: Session,
    aluno: Aluno,
    cod_tur: int | None,
) -> None:
    """Define a única turma atual do aluno nas duas estruturas legadas."""
    if cod_tur is not None and not db.get(Turma, cod_tur):
        raise HTTPException(404, "Turma não encontrada")

    vinculos = list(
        db.scalars(
            select(AluTurma)
            .where(AluTurma.cod_alu == aluno.cod_alu)
            .order_by(AluTurma.id)
        )
    )
    turmas_afetadas = {vinculo.cod_tur for vinculo in vinculos}
    if aluno.cod_tur is not None:
        turmas_afetadas.add(aluno.cod_tur)
    if cod_tur is not None:
        turmas_afetadas.add(cod_tur)

    vinculo_destino = None
    for vinculo in vinculos:
        if cod_tur is not None and vinculo.cod_tur == cod_tur and vinculo_destino is None:
            vinculo_destino = vinculo
        else:
            db.delete(vinculo)

    if cod_tur is not None and vinculo_destino is None:
        proximo_item = (
            db.scalar(
                select(func.max(AluTurma.item)).where(AluTurma.cod_tur == cod_tur)
            )
            or 0
        ) + 1
        db.add(
            AluTurma(
                cod_tur=cod_tur,
                cod_alu=aluno.cod_alu,
                item=proximo_item,
                status="A",
            )
        )

    aluno.cod_tur = cod_tur
    db.flush()
    for turma_afetada in turmas_afetadas:
        atualizar_contagem_turma(db, turma_afetada)
