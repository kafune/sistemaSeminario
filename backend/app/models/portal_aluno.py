from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base


class AcessoPortalAluno(Base):
    __tablename__ = "acessos_portal_aluno"

    cod_alu: Mapped[int] = mapped_column(
        ForeignKey("alunos.cod_alu", ondelete="CASCADE"), primary_key=True
    )
    cpf: Mapped[str] = mapped_column(String(11))
    senha_hash: Mapped[str | None] = mapped_column(String(100))
    codigo_hash: Mapped[str | None] = mapped_column(String(64))
    expira_em: Mapped[datetime | None] = mapped_column(DateTime)

    # A emissão de outro código encerra as sessões da senha anterior.
    versao: Mapped[str] = mapped_column(String(32))
