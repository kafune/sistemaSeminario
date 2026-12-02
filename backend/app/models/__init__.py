from .academico import (
    AluNota,
    AluTurma,
    AtividadeAvaliativa,
    DocTurma,
    Materia,
    NotaAtividade,
    Turma,
)
from .pessoas import Aluno, Professor
from .auth import RegistroAuditoria, Usuario
from .integracoes import (
    ConviteAcessoProfessor,
    ConviteProfessor,
    ImportacaoGoogleForms,
    ItemImportacaoGoogleForms,
)
from .calendario import Aula, CalendarioPublico
from .financeiro import (
    AcessoFinanceiroAluno,
    Cobranca,
    CondicaoFinanceiraAluno,
    ConfiguracaoFinanceira,
    Pagamento,
    PlanoFinanceiro,
    TransacaoBancaria,
)
from .presencas import Chamada, Presenca
from .whatsapp import (
    WhatsappArquivo,
    WhatsappConfiguracao,
    WhatsappDestinatario,
    WhatsappDisparo,
    WhatsappTemplate,
)
from .notificacoes import Notificacao, NotificacaoPreferencia, PushInscricao
from .materiais import MaterialDidatico
from .portal_aluno import AcessoPortalAluno
from .portal_professor import ComunicadoTurma, PlanejamentoAula
from .leads import (
    Lead,
    LeadConsentimentoEvento,
    LeadImportacao,
    LeadImportacaoItem,
    LeadInteracao,
)

__all__ = [
    "Materia", "Turma", "AluTurma", "DocTurma", "AluNota",
    "AtividadeAvaliativa", "NotaAtividade",
    "Aluno", "Professor", "RegistroAuditoria",
    "Usuario", "ImportacaoGoogleForms", "ItemImportacaoGoogleForms",
    "ConviteProfessor", "ConviteAcessoProfessor",
    "Aula", "CalendarioPublico", "Chamada", "Presenca",
    "PlanoFinanceiro", "Cobranca", "Pagamento", "TransacaoBancaria",
    "AcessoFinanceiroAluno", "ConfiguracaoFinanceira",
    "CondicaoFinanceiraAluno",
    "WhatsappConfiguracao", "WhatsappDisparo", "WhatsappDestinatario",
    "WhatsappArquivo", "WhatsappTemplate",
    "Notificacao", "NotificacaoPreferencia", "PushInscricao",
    "MaterialDidatico",
    "AcessoPortalAluno",
    "ComunicadoTurma", "PlanejamentoAula",
    "Lead", "LeadConsentimentoEvento", "LeadImportacao",
    "LeadImportacaoItem", "LeadInteracao",
]
