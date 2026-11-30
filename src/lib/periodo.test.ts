import { describe, expect, it } from 'vitest';
import { rangeParaPeriodicidade } from './periodo';

describe('rangeParaPeriodicidade', () => {
  it('mensal: mês escolhido, inclusive dezembro e virada de ano', () => {
    expect(rangeParaPeriodicidade('mensal', '2026-12-01')).toEqual({ data_inicio: '2026-12-01', data_fim: '2026-12-31' });
    expect(rangeParaPeriodicidade('mensal', '2027-01-01')).toEqual({ data_inicio: '2027-01-01', data_fim: '2027-01-31' });
  });

  it('mensal: fevereiro comum e bissexto', () => {
    expect(rangeParaPeriodicidade('mensal', '2027-02-01').data_fim).toBe('2027-02-28');
    expect(rangeParaPeriodicidade('mensal', '2028-02-01').data_fim).toBe('2028-02-29');
  });

  it('mensal: meses de 30 dias', () => {
    expect(rangeParaPeriodicidade('mensal', '2026-11-01').data_fim).toBe('2026-11-30');
  });

  it('semanal: segunda a domingo, âncora no meio, na segunda e no domingo', () => {
    const semana = { data_inicio: '2026-11-23', data_fim: '2026-11-29' };
    expect(rangeParaPeriodicidade('semanal', '2026-11-25')).toEqual(semana);
    expect(rangeParaPeriodicidade('semanal', '2026-11-23')).toEqual(semana);
    expect(rangeParaPeriodicidade('semanal', '2026-11-29')).toEqual(semana);
  });

  it('semanal: atravessa a virada de ano', () => {
    expect(rangeParaPeriodicidade('semanal', '2026-12-31')).toEqual({ data_inicio: '2026-12-28', data_fim: '2027-01-03' });
  });

  it('trimestral: trimestre civil que contém o mês', () => {
    expect(rangeParaPeriodicidade('trimestral', '2026-11-01')).toEqual({ data_inicio: '2026-10-01', data_fim: '2026-12-31' });
    expect(rangeParaPeriodicidade('trimestral', '2027-01-01')).toEqual({ data_inicio: '2027-01-01', data_fim: '2027-03-31' });
  });

  it('personalizado: devolve a própria referência', () => {
    expect(rangeParaPeriodicidade('personalizado', '2026-12-10')).toEqual({ data_inicio: '2026-12-10', data_fim: '2026-12-10' });
  });
});
