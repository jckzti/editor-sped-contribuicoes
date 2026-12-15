// Portal do SPED, Tabela 4.3.8, versão 1.0.3 (01/04/2026).
// Os códigos 07 a 09 são próprios da CPRB, fora dos ajustes de PIS e Cofins.
const codigos = [
  { codigo: '01', descricao: 'Ação judicial' },
  { codigo: '02', descricao: 'Processo administrativo' },
  { codigo: '03', descricao: 'Legislação tributária' },
  { codigo: '04', descricao: 'Regime Tributário de Transição (RTT)' },
  { codigo: '05', descricao: 'Outras situações' },
  { codigo: '06', descricao: 'Estorno' },
  { codigo: '10', descricao: 'Redução linear de benefícios · Isenção', inicio: '202604' },
  { codigo: '11', descricao: 'Redução linear de benefícios · Alíquota zero', inicio: '202604' },
  { codigo: '12', descricao: 'Redução linear de benefícios · Concessão de crédito tributário', inicio: '202604' },
  { codigo: '25', descricao: 'ICMS de documento complementar de receitas de períodos anteriores', inicio: '201112' },
];

export function codigosAjusteBlocoM(periodo: string) {
  return codigos.filter(({ inicio }) => !inicio || periodo >= inicio);
}
