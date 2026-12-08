'use strict';
/**
 * e2e_sm_ui.js — Verificação funcional da interface OAS-SM no navegador
 * (Playwright + Chromium), nas três modalidades. Sobe o servidor numa porta
 * livre, joga e grava capturas de tela em --saida (padrão: diretório
 * temporário). Não faz parte do npm test (exige navegador).
 *
 * Jogador único: começa direto, aciona meios, abre um contato (prévia de
 * chance), designa, encerra o dia e confere o resultado em frases; recarrega
 * a página (volta à partida) e joga até o relatório de campanha.
 * 1×1 e Estado-Maior com Célula Branca: alternância de vez e intervenção.
 *
 * Uso: node scripts/e2e_sm_ui.js [--saida dir]
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execSync, spawn } = require('child_process');
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));

const args = process.argv.slice(2);
const SAIDA = args.includes('--saida') ? path.resolve(args[args.indexOf('--saida') + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), 'sm-e2e-'));
fs.mkdirSync(SAIDA, { recursive: true });
const PORTA = 3200 + Math.floor(Math.random() * 500);
const URL = `http://localhost:${PORTA}/sm`;
let falhas = 0;
const ok = (c, m) => { console.log(`${c ? '✅' : '❌'} ${m}`); if (!c) falhas++; };

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORTA) }, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1500));
  const nav = await chromium.launch();
  const erros = [];
  const pagina = async () => {
    const ctx = await nav.newContext({ viewport: { width: 1500, height: 920 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => erros.push(e.message));
    p.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
    await p.goto(URL);
    return p;
  };
  const criar = async (p, modalidade, assento, extra = async () => {}) => {
    await p.check(`#form-criar input[name=modalidade][value="${modalidade}"]`);
    await extra();
    await p.selectOption('#criar-assento', assento);
    await p.click('#form-criar button[type=submit]');
    await p.waitForSelector('#espera:not(.hidden)');
    return (await p.textContent('#espera-codigo')).trim();
  };
  const entrar = async (p, codigo, rotulo) => {
    await p.fill('#form-entrar [name=codigo]', codigo);
    await p.click('#btn-consultar');
    await p.click(`#entrar-assentos button:has-text("${rotulo}")`);
    await p.waitForSelector('#espera:not(.hidden)');
  };
  const dia = async p => Number((await p.textContent('#sm-turno')).match(/Dia (\d+)/)[1]);
  const visivel = (p, texto) => p.evaluate(t => [...document.querySelectorAll('button')].some(b => b.offsetParent && !b.disabled && b.textContent.includes(t)), texto);
  // Joga a vez do Azul: autoriza a escalada se houver proposta; senão envia as ordens. Espera o dia mudar.
  const vezAzul = async (p, botao = 'Encerrar o dia') => {
    const d0 = await dia(p);
    // O painel é redesenhado a cada atualização do servidor: clique curto e
    // tolerante (o botão pode ser substituído durante a espera) e nova tentativa.
    const clicar = (t) => p.locator('button:visible', { hasText: t }).first().click({ timeout: 4000 }).catch(() => {});
    for (let k = 0; k < 6 && await dia(p) === d0; k++) {
      if (await p.$('.sm-relatorio')) return;
      if (await visivel(p, 'Autorizar')) await clicar('Autorizar');
      else if (await visivel(p, botao)) await clicar(botao);
      await p.waitForFunction(([d, b]) => {
        const bs = [...document.querySelectorAll('button')].filter(x => x.offsetParent);
        return Number(document.querySelector('#sm-turno').textContent.match(/Dia (\d+)/)[1]) > d || document.querySelector('.sm-relatorio') ||
               bs.some(x => x.textContent.includes('Autorizar')) || !bs.some(x => x.textContent.includes(b));
      }, [d0, botao], { timeout: 10000 }).catch(() => {});
      if (!(await visivel(p, botao)) && !(await visivel(p, 'Autorizar'))) break;
    }
  };

  try {
    // ── Jogador único ──
    const a = await pagina();
    await a.click('#form-rapido button[type=submit]');
    await a.waitForSelector('#jogo:not(.hidden)');
    ok(await dia(a) === 1, 'único: "Começar a operação" leva direto ao dia 1, sem sala de espera');
    ok(/Sua vez: ordens do dia 1/.test(await a.textContent('#sm-vez-painel')), 'único: painel "Sua vez" com o passo a passo do dia');
    ok(await a.$('#sm-fases li[aria-current=step]') !== null, 'único: trilha do dia marca a fase atual');
    await a.click('button:has-text("Acionar o salvamento e a pronto emprego")');
    ok(/acionar /.test(await a.textContent('#sm-resumo')), 'único: acionamentos aparecem no resumo da jogada');
    await a.screenshot({ path: path.join(SAIDA, 'sm_unico_dia1.png') });
    await vezAzul(a);
    await vezAzul(a);
    // Contato: abre o cartão, vê a prévia e designa um meio pronto.
    await a.click('.sm-contato > button.cab');
    const det = await a.textContent('.sm-detalhe');
    ok(/Até onde agir/.test(det) && /(quase certo|provável|arriscado|remoto)/.test(det), 'único: o cartão do contato mostra até onde agir e a chance de cada meio');
    const designar = await a.$('.sm-detalhe .sm-acao:not([disabled]):has-text("Designar")');
    let nomeMeio = null;
    if (designar) {
      nomeMeio = (await designar.evaluate(b => b.closest('.sm-meio').querySelector('b').textContent)).trim();
      await designar.click();
    }
    ok(nomeMeio && (await a.textContent('#sm-resumo')).includes(nomeMeio), `único: a ordem entra no resumo (${nomeMeio})`);
    await a.screenshot({ path: path.join(SAIDA, 'sm_unico_ordem.png') });
    const d3 = await dia(a);
    await vezAzul(a);
    const res = await a.textContent('.sm-resultado');
    ok(res.includes(`Resultado do dia ${d3}`) && (!nomeMeio || res.includes(nomeMeio)), 'único: o resultado do dia conta o que a ordem conseguiu');
    await a.screenshot({ path: path.join(SAIDA, 'sm_unico_resultado.png') });
    await a.click('.sm-abas button[data-aba=diario]');
    ok(/o que aconteceu/.test(await a.textContent('#aba-diario')), 'único: diário do dia anterior');
    await a.click('.sm-abas button[data-aba=ordens]');
    await a.click('#jogo [data-ajuda]');
    ok(await a.$('#sm-ajuda[open]') !== null, 'único: ajuda e glossário abrem');
    await a.keyboard.press('Escape');
    // Recarregar volta à partida.
    const dAntes = await dia(a);
    await a.reload();
    await a.waitForSelector('#jogo:not(.hidden)');
    ok(await dia(a) === dAntes, 'único: ao recarregar a página, volta à partida');
    for (let k = 0; k < 40 && !(await a.$('.sm-relatorio')); k++) await vezAzul(a);
    const rel = await a.$('.sm-relatorio');
    ok(rel && /O que estava oculto/.test(await rel.textContent()), 'único: a campanha termina no relatório, que revela o que estava oculto');
    await a.screenshot({ path: path.join(SAIDA, 'sm_unico_relatorio.png') });

    // ── Confronto 1×1 ──
    const az = await pagina(), vm = await pagina();
    const cod = await criar(az, '1x1', 'azul');
    await entrar(vm, cod, 'Adversário');
    await az.click('#btn-iniciar');
    await vm.waitForSelector('#jogo:not(.hidden)');
    await vm.waitForSelector('button:has-text("Enviar lance")');
    ok(true, '1×1: o adversário recebe a vez');
    await vm.click('button:has-text("Adicionar")');
    await vm.screenshot({ path: path.join(SAIDA, 'sm_1x1_vermelho.png') });
    await vm.click('button:has-text("Enviar lance")');
    await az.waitForSelector('button:has-text("Encerrar o dia")');
    ok(true, '1×1: depois do lance adversário, o Azul recebe a vez');
    await vezAzul(az);
    await vm.waitForSelector('button:has-text("Enviar lance")');
    ok(/Dia 2/.test(await vm.textContent('#sm-turno')), '1×1: o dia 2 começa no lance adversário');
    await az.screenshot({ path: path.join(SAIDA, 'sm_1x1_azul.png') });

    // ── Estado-Maior com Célula Branca ──
    const cp = await pagina(), dn = await pagina(), cb = await pagina();
    const cod2 = await criar(cp, 'distribuido', 'COMPAAz', async () => { await cp.check('input[name=celulaBranca]'); });
    await entrar(dn, cod2, '1º Distrito Naval');
    await entrar(cb, cod2, 'Célula Branca');
    ok(/segue a doutrina/.test(await cp.textContent('#espera-assentos')), 'Estado-Maior: estações vazias seguem a doutrina');
    await cp.click('#btn-iniciar');
    await cb.waitForSelector('button:has-text("Vermelho pelo motor")');
    await cb.selectOption('.sm-sec.cb select[aria-label="Tipo de intervenção"]', 'injetar_evento');
    await cb.fill('.sm-sec.cb input[aria-label=Justificativa]', 'exercitar a decisão de escalada');
    await cb.click('button:has-text("Registrar intervenção")');
    await cb.waitForSelector('.sm-msg.celula');
    ok(true, 'Estado-Maior: a Célula Branca registra intervenção com justificativa');
    await cb.screenshot({ path: path.join(SAIDA, 'sm_em_celula.png') });
    await cb.click('button:has-text("Vermelho pelo motor")');
    await dn.waitForSelector('button:has-text("Enviar ordens da estação")');
    await dn.click('button:has-text("Enviar ordens da estação")');
    await dn.waitForSelector('button:has-text("Reenviar ordens")');
    ok(true, 'Estado-Maior: depois de enviar, a estação pode reenviar até as demais decidirem');
    await cp.waitForSelector('button:has-text("Enviar ordens da estação")');
    await cp.screenshot({ path: path.join(SAIDA, 'sm_em_compaaz.png') });
    await vezAzul(cp, 'Enviar ordens da estação');
    await cb.waitForFunction(() => /Dia 2/.test(document.querySelector('#sm-turno').textContent), null, { timeout: 10000 });
    ok(true, 'Estado-Maior: o dia fecha com COMPAAz e 1º DN humanos e as demais estações pela doutrina');
    await dn.screenshot({ path: path.join(SAIDA, 'sm_em_dn.png') });
  } catch (e) {
    ok(false, `fluxo interrompido: ${e.message.slice(0, 700)}`);
  } finally {
    ok(erros.length === 0, `sem erros de página${erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''}`);
    await nav.close(); srv.kill();
    console.log(`capturas em ${SAIDA}`);
    process.exit(falhas ? 1 : 0);
  }
})();
