'use strict';

// ═════════════════════════════════════════════════════════════════════════════
// sm_client.js — Interface da OAS-SM (jogador único, confronto 1×1, estações
// distribuídas). Reusa a carta, a grade e os contadores do jogo base (hex.js,
// terrain.js, units.js). Toda regra está no servidor (shared/sm/sala.js); o
// cliente só monta ordens e mostra a visão do seu assento.
//
// Padrões de interface trazidos do MANDATO (velhomarinheiro/mandato): trilha
// de fases com a atual marcada, painel "Sua vez" com o que falta fazer, cartão
// do contato que abre as opções no lugar, prévia de chance e de risco antes de
// confirmar, controles indisponíveis com o motivo escrito, resumo fixo da
// jogada, decisão reenviável até o dia fechar, diário em linguagem natural e
// relatório final que revela o que estava oculto.
// ═════════════════════════════════════════════════════════════════════════════

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, ...filhos) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) n.append(f.nodeType ? f : document.createTextNode(String(f)));
  return n;
};
const opcoes = (pares, sel) => pares.map(([v, r]) => el('option', { value: v, selected: v === sel }, r));
const num = (v, d = 1) => (v == null ? '—' : Number(v).toFixed(d).replace('.', ','));

// ─── Rótulos (as regras vivem no servidor) ───────────────────────────────────
const ETAPAS = ['deteccao', 'identificacao', 'interrogacao', 'abordagem', 'inspecao', 'apresamento'];
const ROT_ETAPA = { deteccao: 'detecção', identificacao: 'identificação', interrogacao: 'interrogação',
  abordagem: 'abordagem', inspecao: 'inspeção', apresamento: 'apresamento' };
const AJUDA_ETAPA = { deteccao: 'localizar o contato', identificacao: 'saber o que é', interrogacao: 'contato por rádio ou visual',
  abordagem: 'visita a bordo (GVI)', inspecao: 'vistoria da carga e documentos', apresamento: 'conduzir ao porto' };
const ROT_EST = { COMPAAz: 'COMPAAz (Comando de Patrulha)', ComemCh: 'Esquadra', 'Com2ºDN': '2º Distrito Naval',
  'Com1ºDN': '1º Distrito Naval', 'Com8ºDN': '8º Distrito Naval', 'Com5ºDN': '5º Distrito Naval', celula: 'Célula Branca',
  azul: 'Força Azul (todas as estações)', vermelho: 'Adversário (Força Vermelha)' };
const CURTO_EST = { COMPAAz: 'COMPAAz', ComemCh: 'Esquadra', 'Com2ºDN': '2º DN', 'Com1ºDN': '1º DN', 'Com8ºDN': '8º DN', 'Com5ºDN': '5º DN' };
const ROT_AREA = { '2DN': '2º DN (BA–SE)', '1DN': '1º DN (RJ–ES)', '8DN': '8º DN (SP)', '5DN': '5º DN (SC–RS)' };
const ESTACOES = ['COMPAAz', 'ComemCh', 'Com2ºDN', 'Com1ºDN', 'Com8ºDN', 'Com5ºDN'];
const AREAS = [{ id: '2DN', est: 'Com2ºDN', linhas: [0, 5], rot: '2º DN' }, { id: '1DN', est: 'Com1ºDN', linhas: [6, 9], rot: '1º DN' },
               { id: '8DN', est: 'Com8ºDN', linhas: [10, 11], rot: '8º DN' }, { id: '5DN', est: 'Com5ºDN', linhas: [12, 19], rot: '5º DN' }];
const POSTURAS = ['Rotina', 'Tensão', 'Crise', 'Conflito'];
const AJUDA_POSTURA = [
  'Rotina: patrulha e repressão a ilícitos; abordagens com consentimento.',
  'Tensão: padrão de incidentes híbridos; vigilância reforçada.',
  'Crise: dano a infraestrutura com autoria robusta; abordagem coercitiva permitida.',
  'Conflito: ataque armado atribuído; a campanha termina em combate aberto.'];
const APOIOS = [
  ['mpa', 'Patrulha aérea (FAB)', 'Chega em 1 dia, por 1 dia. Melhora o quadro em toda ação.'],
  ['pf', 'Polícia Federal', 'Chega em 1 dia, por 3 dias. Reforça a repressão ao narcotráfico.'],
  ['rf', 'Receita Federal', 'Chega em 1 dia, por 3 dias. Reforça a repressão ao contrabando.'],
  ['ibama', 'IBAMA', 'Chega em 2 dias, por 3 dias. Reforça a repressão à pesca ilegal e a crimes ambientais.'],
  ['censipam', 'CENSIPAM (imagens)', 'Chega em 1 dia, por 2 dias. Melhora o quadro em toda ação.'],
  ['intl', 'Inteligência internacional', 'Chega em 3 dias, por 5 dias. Acelera o esclarecimento da autoria.']];
const CAMPANHAS = [
  ['comunicacao_estrategica', 'Comunicação estratégica', 'Recupera apoio da opinião pública.'],
  ['transparencia', 'Transparência proativa', 'Esclarece uma ação frágil antes que a desinformação a explore.'],
  ['prova_documentada', 'Divulgar prova documentada', 'Exige prova obtida numa inspeção; recupera muito apoio.'],
  ['prebunking', 'Comunicação preventiva', 'Protege por 3 dias contra a desinformação.']];
const ROT_VETOR = { frota_sombra: 'frota-sombra', milicia_maritima: 'milícia marítima', sabotagem_submarina: 'sabotagem submarina',
  usv_uav: 'drones sem identificação', gnss: 'interferência GNSS', ciber: 'ataque cibernético', minagem: 'minagem encoberta', lawfare: 'desinformação' };
const DESFECHO = { indecisa: 'Resultado indefinido', vitoria_azul: 'Êxito da Força Azul', vitoria_vermelha: 'Êxito do adversário',
  derrota_estrategica_azul: 'A operação perdeu sustentação política', derrota_vermelha_kcv: 'Conflito aberto: o navio-capitânia adversário foi perdido',
  conflito_vitoria_azul: 'Conflito aberto: êxito da Força Azul', conflito_vitoria_vermelha: 'Conflito aberto: êxito do adversário', conflito_indeciso: 'Conflito aberto, sem decisão' };
const CRISES = [['crimes_ilicitos', 'Crimes e ilícitos no mar'], ['sabotagem_ic', 'Sabotagem de infraestrutura'],
                ['pesca_massa', 'Pesca ilegal em massa'], ['sar', 'Salvamento (SAR)'], ['desastre', 'Resposta a desastres']];
const OCORRENCIAS = [['narcotrafico', 'Narcotráfico'], ['contrabando', 'Contrabando'], ['pesca_iuu', 'Pesca ilegal'],
                     ['crime_ambiental', 'Crime ambiental'], ['pirataria', 'Pirataria'], ['imigracao', 'Imigração irregular']];
const ATRASO = { sar: 0, fpe: 1, demais: 2 };
const ROT_ESC = { sar: 'navio de salvamento', fpe: 'pronto emprego', demais: 'aprestamento' };
const PATRULHA = ['fragata', 'corveta', 'patrulha_oc', 'patrulha_c', 'inspecao_naval', 'submarino', 'usv'];
const rotuloChance = p => (p >= 0.9 ? 'quase certo' : p >= 0.6 ? 'provável' : p >= 0.3 ? 'arriscado' : 'remoto');
const chance = p => `${rotuloChance(p)}${$('tg-numeros').checked ? ` (${Math.round(p * 100)}%)` : ''}`;
const quando = d => (d <= 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`);

// Ícones extras (sem tocar units.js): tipo → [sigla, PNG existente]
const EXTRA = {
  inspecao_naval: ['IN', 'barco 2.png'], mcm: ['MC', 'navio.png'], usv: ['US', 'barco 2.png'], rov: ['RV', 'submarino.png'],
  uav: ['UA', 'aviao-de-combate.png'], gvi: ['FN', 'navio-de-guerra.png'],
  oc_narcotrafico: ['NC', 'navio.png'], oc_contrabando: ['CT', 'barco-de-carga.png'], oc_pesca_iuu: ['PE', 'barco-de-pesca.png'],
  oc_crime_ambiental: ['AM', 'navio.png'], oc_pirataria: ['PI', 'barco 2.png'], oc_imigracao: ['IM', 'navio.png'],
  hx_frota_sombra: ['FS', 'petroleiro.png'], hx_milicia_maritima: ['MI', 'barco-de-pesca.png'], hx_sabotagem_submarina: ['SB', 'submarino 2.png'],
  hx_usv_uav: ['UV', 'barco 2.png'], hx_gnss: ['GN', 'navio.png'], hx_minagem: ['MN', 'navio.png'], hx_null: ['??', 'navio.png'],
};
for (const [t, [ab, png]] of Object.entries(EXTRA)) { TYPE_ABBR[t] = ab; PNG_TYPE_MAP[t] = png; if (!ICON_TYPES.includes(t)) ICON_TYPES.push(t); }

// ─── Estado do cliente ───────────────────────────────────────────────────────
const socket = io('/sm');
const guardado = (() => { try { return JSON.parse(localStorage.getItem('smSessao') || 'null'); } catch { return null; } })();
let sessao = guardado;
let ultimo = null;                       // { meta, situacao }
let plano = novoPlano();
let planoVerm = { acoes: [], desinformacao: false, gatilho: '', empregoAberto: false };
let contatoSel = null, filtroEst = 'todas', turnoPlano = -1, resultadoVisto = 0, chaveVez = '';
let iniciarAoCriar = false;
const etapaEscolhida = {};               // contato → etapa-alvo escolhida
const rotulos = {};                      // id do contato → rótulo (para frases de dias passados)
const hibVistos = new Set();             // contatos de interesse que o Azul chegou a ver
let zoom = 1, panX = 0, panY = 0;
function novoPlano() { return { designacoes: [], pedidos: [], campanha: null, acionar: new Set() }; }
const salvarSessao = s => { try { s ? localStorage.setItem('smSessao', JSON.stringify(s)) : localStorage.removeItem('smSessao'); } catch { /* sem armazenamento */ } };

function anunciar(texto, urgente = false) {
  const r = $(urgente ? 'sm-anuncio-urgente' : 'sm-anuncio');
  r.textContent = ''; setTimeout(() => { r.textContent = texto; }, 50);
}

// ─── Lobby ───────────────────────────────────────────────────────────────────
const fc = $('form-criar'), fr = $('form-rapido'), fe = $('form-entrar');
const marcados = (f, n) => [...f.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
function assentosDaModalidade() {
  const m = fc.modalidade.value;
  $('lbl-celula').style.display = m === 'distribuido' ? '' : 'none';
  const lista = m === 'unico' ? [['azul', 'Força Azul']] : m === '1x1' ? [['azul', 'Força Azul'], ['vermelho', 'Adversário (Força Vermelha)']]
    : [...ESTACOES.map(e => [e, ROT_EST[e]]), ...(fc.celulaBranca.checked ? [['celula', 'Célula Branca (árbitro)']] : [])];
  $('criar-assento').replaceChildren(...opcoes(lista));
}
fc.addEventListener('change', e => { if (e.target.name === 'modalidade' || e.target.name === 'celulaBranca') assentosDaModalidade(); });
assentosDaModalidade();
fr.addEventListener('submit', e => {
  e.preventDefault();
  iniciarAoCriar = true;
  socket.emit('sm:criar', { cfg: { modalidade: 'unico', dificuldade: fr.dificuldade.value, duracaoDias: Number(fr.duracaoDias.value) },
    assento: 'azul', nome: fr.nome.value });
});
fc.addEventListener('submit', e => {
  e.preventDefault();
  const cfg = {
    modalidade: fc.modalidade.value, dificuldade: fc.dificuldade.value, duracaoDias: Number(fc.duracaoDias.value),
    intensidadeHibrida: Number(fc.intensidadeHibrida.value), nivelInicial: Number(fc.nivelInicial.value),
    areasAtivas: marcados(fc, 'area'), fontesAtivas: marcados(fc, 'fonte'),
    trilhas: { defesa: fc.defesa.checked, constabular: fc.constabular.checked },
    apoioExterno: fc.apoioExterno.checked ? 1 : 0, celulaBranca: fc.modalidade.value === 'distribuido' && fc.celulaBranca.checked,
  };
  socket.emit('sm:criar', { cfg, assento: $('criar-assento').value, nome: fc.nome.value });
});
$('btn-consultar').addEventListener('click', () => socket.emit('sm:consultar', { codigo: fe.codigo.value.trim() }));
socket.on('sm:sala', s => {
  const mod = { unico: 'jogador único', '1x1': 'confronto 1×1', distribuido: 'Estado-Maior' }[s.modalidade] ?? s.modalidade;
  $('entrar-assentos').replaceChildren(el('div', { class: 'sm-nota' }, `Sala ${s.codigo} · ${mod}${s.fase !== 'lobby' ? ' · em andamento' : ''}`),
    ...s.assentos.map(a => el('button', { class: 'act-btn', type: 'button', disabled: !!a.jogador,
      onclick: () => socket.emit('sm:entrar', { codigo: s.codigo, assento: a.id, nome: fe.nome.value }) },
      a.jogador ? `${ROT_EST[a.id] ?? a.rotulo} — ocupado por ${a.jogador}` : `Assumir: ${ROT_EST[a.id] ?? a.rotulo}`)));
});
if (guardado?.codigo) { $('voltar-codigo').textContent = guardado.codigo; $('voltar-sala').classList.remove('hidden'); }
$('btn-voltar').addEventListener('click', () => socket.emit('sm:entrar', { codigo: sessao.codigo, token: sessao.token }));
$('btn-esquecer').addEventListener('click', () => { salvarSessao(null); sessao = null; $('voltar-sala').classList.add('hidden'); });
socket.on('sm:sessao', s => { sessao = s; salvarSessao(s); });
socket.on('connect', () => { if (sessao?.token) socket.emit('sm:entrar', { codigo: sessao.codigo, token: sessao.token }); });
socket.on('sm:erro', msg => {
  if (/Sala não encontrada/.test(msg) && sessao) { salvarSessao(null); sessao = null; $('voltar-sala').classList.add('hidden'); }
  if (!$('jogo').classList.contains('hidden')) { const f = $('sm-erro'); f.textContent = msg.replace(/^sala: /, ''); f.classList.remove('hidden'); setTimeout(() => f.classList.add('hidden'), 6000); }
  else $('lobby-erro').textContent = msg;
});
socket.on('sm:estado', estado => {
  ultimo = estado;
  if (iniciarAoCriar && estado.meta.fase === 'lobby') { iniciarAoCriar = false; socket.emit('sm:iniciar'); return; }
  mostrar();
});
$('btn-iniciar').addEventListener('click', () => socket.emit('sm:iniciar'));
document.querySelectorAll('[data-ajuda]').forEach(b => b.addEventListener('click', () => $('sm-ajuda').showModal()));

// ─── Roteamento das telas ────────────────────────────────────────────────────
function mostrar() {
  const { meta, situacao: s } = ultimo;
  const lobby = meta.fase === 'lobby';
  $('lobby').classList.add('hidden');
  $('espera').classList.toggle('hidden', !lobby);
  $('jogo').classList.toggle('hidden', lobby);
  document.body.classList.toggle('em-jogo', !lobby);
  if (lobby) return mostrarEspera(meta);
  const diaNovo = meta.dia !== turnoPlano;
  if (diaNovo) { plano = novoPlano(); planoVerm = { acoes: [], desinformacao: false, gatilho: '', empregoAberto: false }; turnoPlano = meta.dia; contatoSel = null; }
  if (s) {
    for (const o of s.ocorrencias ?? []) rotulos[o.id] = o.rotulo;
    for (const h of s.contatosHibridos ?? []) { rotulos[h.id] = h.rotulo; hibVistos.add(h.id); }
  }
  cabecalho(); fases(); abaOrdens(); abaDiario(); abaSala(); resumo(); desenhar();
  if (diaNovo) $('aba-ordens').scrollTop = 0;
  const minha = meta.aguardando.includes(meta.meuAssento);
  const chave = `${meta.fase}|${meta.dia}|${minha}`;
  if (chave !== chaveVez) {
    chaveVez = chave;
    if (minha) { anunciar(`Sua vez: ${rotFase(meta.fase)}, dia ${meta.dia}.`); $('sm-vez-titulo')?.focus({ preventScroll: true }); }
    if (meta.fase === 'encerrada') anunciar('A campanha terminou. O relatório está nas ordens.', true);
  }
}
function mostrarEspera(meta) {
  $('espera-codigo').textContent = meta.codigo; $('espera-codigo2').textContent = meta.codigo;
  $('espera-codigo2').setAttribute('aria-label', `Código: ${meta.codigo.split('').join(' ')}`);
  $('espera-modalidade').textContent = { unico: 'Jogador único', '1x1': 'Confronto 1×1', distribuido: 'Estado-Maior' }[meta.modalidade];
  $('espera-assentos').replaceChildren(...meta.assentos.map(a => el('li', {}, el('span', {}, ROT_EST[a.id] ?? a.rotulo),
    a.jogador ? el('b', {}, a.jogador + (a.id === meta.meuAssento ? ' (você)' : '')) : el('span', { class: 'livre' }, meta.modalidade === 'distribuido' ? 'segue a doutrina' : 'livre'))));
}

// ─── Cabeçalho e trilha do dia ───────────────────────────────────────────────
const rotFase = f => ({ vermelho: 'ação do adversário', azul: 'ordens do dia', escalada: 'decisão de escalada', encerrada: 'campanha encerrada' }[f] ?? f);
function rotPapel(meta) {
  if (meta.papel === 'vermelho') return 'ADVERSÁRIO';
  if (meta.papel === 'celula') return 'CÉLULA BRANCA';
  return meta.modalidade === 'distribuido' ? (CURTO_EST[meta.meuAssento] ?? meta.meuAssento).toUpperCase() : 'FORÇA AZUL';
}
function cabecalho() {
  const { meta, situacao: s } = ultimo;
  const b = $('sm-papel');
  b.textContent = rotPapel(meta);
  b.className = `team-badge ${meta.papel === 'vermelho' ? 'red' : meta.papel === 'celula' ? 'facilitator' : 'blue'}`;
  $('sm-turno').textContent = `Dia ${meta.dia} de ${s.duracao}`;
  const pz = $('sm-postura'), n = s.postura.nivel;
  pz.textContent = POSTURAS[n]; pz.className = `sm-postura n${n}`; pz.title = `Postura: ${AJUDA_POSTURA[n]}`;
  const ap = s.informacional.apoio, cu = s.informacional.custoPolitico, teto = s.informacional.teto;
  const ma = $('med-apoio'), mc = $('med-custo');
  ma.querySelector('i').style.width = `${ap}%`; ma.querySelector('em').textContent = `${Math.round(ap)}%`;
  ma.setAttribute('aria-valuenow', Math.round(ap)); ma.setAttribute('aria-valuetext', `Opinião pública: ${Math.round(ap)}% de apoio`);
  ma.classList.toggle('baixo', ap < 30);
  mc.querySelector('i').style.width = `${Math.min(100, 100 * cu / teto)}%`; mc.querySelector('em').textContent = `${num(cu)} de ${teto}`;
  mc.setAttribute('aria-valuenow', cu); mc.setAttribute('aria-valuemax', teto); mc.setAttribute('aria-valuetext', `Desgaste político: ${num(cu)} de ${teto}`);
  mc.classList.toggle('alto', cu > 0.7 * teto);
}
function fases() {
  const { meta } = ultimo;
  const ordem = ['vermelho', 'azul', 'escalada'];
  const nomes = { vermelho: 'Adversário age', azul: 'Suas ordens', escalada: 'Escalada', resultado: 'Resultado' };
  const i = ordem.indexOf(meta.fase);
  $('sm-fases').replaceChildren(...[...ordem, 'resultado'].map((f, k) => el('li', {
    class: meta.fase === 'encerrada' || (i >= 0 && k < i) ? 'feita' : null, 'aria-current': f === meta.fase ? 'step' : null },
    el('span', { class: 'num' }, el('span', {}, k + 1)), nomes[f])),
    el('li', { class: 'sm-fases-info' }, meta.fase === 'encerrada' ? 'Campanha encerrada'
      : meta.aguardando.includes(meta.meuAssento) ? `Sua vez — ${rotFase(meta.fase)}`
      : meta.aguardando.length ? `Aguardando: ${meta.aguardando.map(a => CURTO_EST[a] ?? ROT_EST[a] ?? a).join(', ')}` : ''));
}

// ─── Aba Ordens ──────────────────────────────────────────────────────────────
function abaOrdens() {
  const { meta, situacao: s } = ultimo;
  const blocos = [];
  if (meta.fase === 'encerrada') blocos.push(relatorio(meta, s));
  if (meta.papel === 'azul') blocos.push(...ordensAzuis(meta, s));
  else if (meta.papel === 'vermelho') blocos.push(...lanceVermelho(meta, s, false));
  else blocos.push(...painelCelula(meta, s));
  $('aba-ordens').replaceChildren(...blocos.filter(Boolean));
}

// Contatos sob as minhas estações (ilícitos do Distrito; ameaças híbridas: Distrito ou Esquadra).
function meusContatos(meta, s) {
  const minhas = new Set(meta.minhasEstacoes);
  const hib = s.contatosHibridos.filter(h => minhas.has('ComemCh') || minhas.has(h.responsavel))
    .map(h => ({ ...h, hib: true, prazo: h.restante, estacoes: ['ComemCh', h.responsavel].filter(e => minhas.has(e)) }));
  const oc = s.ocorrencias.filter(o => minhas.has(o.responsavel))
    .map(o => ({ ...o, hib: false, prazo: o.turnosRestantes, estacoes: [o.responsavel] }));
  return [...hib, ...oc].sort((a, b) => a.prazo - b.prazo || (b.hib - a.hib));
}
const ordemDo = id => plano.designacoes.find(d => d.contato === id);
const usadas = est => plano.designacoes.filter(d => d.estacao === est).length;

/** Situação de um meio para a ordem do dia: pronto, ou o motivo de não estar. */
function estadoMeio(m) {
  const ordem = plano.designacoes.find(d => d.meio === m.id);
  if (ordem) return { pronto: false, ordem, motivo: ordem.patrulha ? 'já designado: patrulha' : `já designado: ${rotulos[ordem.contato] ?? ordem.contato}` };
  if (m.disponivel) return { pronto: true, texto: 'pronto agora' };
  if (plano.acionar.has(m.id)) {
    if (m.escalao === 'sar') return { pronto: true, texto: 'acionado agora: pronto hoje' };
    return { pronto: false, motivo: `acionado agora: pronto ${quando(ATRASO[m.escalao] ?? 2)}` };
  }
  if (m.acionado) return { pronto: false, motivo: m.prontoEm != null ? `a caminho: pronto no dia ${m.prontoEm}` : 'indisponível hoje' };
  if (m.escalao === null && ['usv', 'rov'].includes(m.type)) return { pronto: true, texto: 'pronto agora' };
  if (m.escalao) return { pronto: false, acionavel: true, motivo: `em prontidão (${ROT_ESC[m.escalao]}): acione — fica pronto ${quando(ATRASO[m.escalao] ?? 2)}` };
  return { pronto: false, motivo: 'não recebe ordens diretas (apoio da estação)' };
}

function ordensAzuis(meta, s) {
  const out = [];
  const minha = meta.aguardando.includes(meta.meuAssento);
  out.push(resultadoDoDia(meta, s));
  if (meta.fase === 'escalada' && meta.proposta) out.push(cartaoEscalada(meta));
  out.push(painelVez(meta, s, minha));
  if (meta.fase === 'encerrada') return out;
  const podeOrdenar = meta.fase === 'azul' && (minha || meta.enviado);
  out.push(secaoContatos(meta, s, podeOrdenar));
  if (podeOrdenar) {
    out.push(secaoProntidao(meta, s));
    if (meta.minhasEstacoes.includes('COMPAAz')) out.push(...painelCOMPAAz(s));
  }
  return out;
}

function painelVez(meta, s, minha) {
  if (meta.fase === 'encerrada') return null;
  if (!(minha || meta.enviado) || meta.fase !== 'azul') {
    const quem = meta.aguardando.map(a => ROT_EST[a] ?? a).join(', ');
    const txt = meta.fase === 'azul' && meta.enviado ? 'Ordens enviadas. Você pode alterá-las e reenviar até as demais estações decidirem.'
      : meta.fase === 'vermelho' ? 'O adversário está agindo. Suas ordens aparecem aqui quando for a sua vez.'
      : meta.fase === 'escalada' ? 'Aguardando a decisão de escalada do COMPAAz.' : 'Aguardando.';
    return el('section', { class: 'sm-vez aguardando', id: 'sm-vez-painel' },
      el('h2', { id: 'sm-vez-titulo', tabindex: '-1' }, 'Aguardando'), el('div', { class: 'sm-sub' }, txt), quem ? el('div', { class: 'sm-sub' }, `Falta decidir: ${quem}.`) : null);
  }
  const cs = meusContatos(meta, s);
  const comOrdem = cs.filter(c => ordemDo(c.id)).length;
  const urgentesSem = cs.filter(c => c.prazo <= 1 && !ordemDo(c.id)).length;
  const meus = s.meios.filter(m => meta.minhasEstacoes.includes(m.estacao));
  const prontos = meus.filter(m => estadoMeio(m).pronto).length;
  const acionaveis = meus.filter(m => estadoMeio(m).acionavel).length;
  const itens = [];
  if (s.ultimoDia) itens.push(el('li', { class: resultadoVisto >= s.ultimoDia.turno ? 'feito' : null }, el('span', {}, 'Veja o resultado do dia anterior', el('small', {}, 'Logo acima: o que cada ordem conseguiu.'))));
  itens.push(el('li', { class: plano.acionar.size ? 'feito' : acionaveis && !prontos ? 'atencao' : null },
    el('span', {}, 'Acione meios', el('small', {}, `${prontos} prontos agora · ${acionaveis} em prontidão${plano.acionar.size ? ` · ${plano.acionar.size} acionados hoje` : ''}`))));
  itens.push(el('li', { class: urgentesSem ? 'atencao' : cs.length && comOrdem ? 'feito' : null },
    el('span', {}, 'Responda aos contatos', el('small', {}, cs.length ? `${comOrdem} de ${cs.length} com ordem${urgentesSem ? ` · ${urgentesSem} urgente(s) sem ordem` : ''}` : 'Nenhum contato no quadro agora.'))));
  if (meta.minhasEstacoes.includes('COMPAAz'))
    itens.push(el('li', { class: plano.pedidos.length || plano.campanha ? 'feito' : null }, el('span', {}, 'Peça apoio e cuide da comunicação', el('small', {}, 'Seção COMPAAz, mais abaixo.'))));
  itens.push(el('li', {}, el('span', {}, 'Encerre o dia', el('small', {}, 'Botão no rodapé. Sem ordens, as estações ficam paradas.'))));
  return el('section', { class: 'sm-vez', id: 'sm-vez-painel' },
    el('h2', { id: 'sm-vez-titulo', tabindex: '-1' }, minha ? `Sua vez: ordens do dia ${meta.dia}` : `Ordens enviadas — ajuste e reenvie se quiser`, el('span', { class: 'sm-sub' }, meta.minhasEstacoes.length > 1 ? `${meta.minhasEstacoes.length} estações` : ROT_EST[meta.meuAssento])),
    el('ol', { class: 'sm-checklist' }, ...itens),
    s.crises.filter(c => c.status === 'ativa').map(c => el('div', { class: 'sm-alerta' }, `Crise em curso: ${c.rotulo} (${ROT_AREA[c.area] ?? c.area})`)),
    s.tarefas.length ? el('div', { class: 'sm-alerta' }, `${s.tarefas.length} tarefa(s) de salvamento ou desastre: a doutrina envia o navio de salvamento.`) : null);
}

function cartaoEscalada(meta) {
  const p = meta.proposta;
  const minha = meta.aguardando.includes(meta.meuAssento);
  const efeito = p.para === 3 ? 'No Conflito, a campanha termina em combate naval aberto.'
    : p.para > p.de ? `As regras de engajamento se ampliam: ${AJUDA_POSTURA[p.para]}` : `As regras de engajamento voltam a ser mais restritas: ${AJUDA_POSTURA[p.para]}`;
  return el('section', { class: 'sm-proposta', role: 'region', 'aria-label': 'Decisão de escalada' },
    el('h2', {}, p.para > p.de ? `Elevar a postura: ${POSTURAS[p.de]} → ${POSTURAS[p.para]}?` : `Reduzir a postura: ${POSTURAS[p.de]} → ${POSTURAS[p.para]}?`),
    el('div', { class: 'sm-sub' }, `Proposta do Comando da Esquadra. Motivo: ${p.gatilho}.`),
    el('div', {}, efeito),
    minha ? el('div', { class: 'sm-linha' },
      el('button', { class: 'act-btn red', onclick: () => socket.emit('sm:enviar', { tipo: 'autorizar', payload: { autorizado: true } }) }, 'Autorizar'),
      el('button', { class: 'act-btn', onclick: () => socket.emit('sm:enviar', { tipo: 'autorizar', payload: { autorizado: false } }) }, `Manter ${POSTURAS[p.de]}`))
      : el('div', { class: 'sm-sub' }, 'Aguardando a decisão do COMPAAz.'));
}

// ─── Resultado do dia anterior (diário em frases) ────────────────────────────
function frasesDoDia(meta, s, dia) {
  const fr = [];
  const infra = Object.fromEntries(s.infraestrutura.map(i => [i.id, i.nome]));
  for (const r of dia.registro ?? []) {
    const alvo = rotulos[r.contato] ? `${rotulos[r.contato]} (${r.contato})` : r.contato;
    if (r.tipo === 'encontro') {
      const ets = r.resultado?.etapas ?? [];
      const iAlvo = ETAPAS.indexOf(r.etapaAlvo), iAt = r.resultado?.efetivo ? ETAPAS.indexOf(r.resultado.etapaAtingida) : -1;
      const falha = ets.find(x => !x.sucesso);
      if (iAt >= iAlvo && iAlvo >= 0) fr.push(['bom', `${r.unidade} chegou à ${ROT_ETAPA[r.etapaAlvo]} — ${alvo}.`]);
      else if (falha) fr.push(['ruim', `${r.unidade} falhou na ${ROT_ETAPA[falha.etapa]}${iAt >= 0 ? ` (parou na ${ROT_ETAPA[ETAPAS[iAt]]})` : ''} — ${alvo}.`]);
      else fr.push(['neutro', `${r.unidade} não teve encontro — ${alvo}.`]);
    } else if (r.tipo === 'patrulha') fr.push(['neutro', `${r.unidade} patrulhou e não encontrou contatos ocultos.`]);
    else if (r.tipo === 'sar') fr.push(['bom', `${(r.meios ?? []).join(', ') || 'Meios'} atenderam a tarefa de salvamento ou desastre (${ROT_AREA[r.area] ?? r.area}).`]);
    else if (r.tipo === 'efeito') fr.push(['ruim', `Ação hostil consumada: ${ROT_VETOR[r.vetor] ?? r.vetor} contra ${infra[r.alvo] ?? r.alvo}.`]);
    else if (r.tipo === 'terceiros') for (const a of r.avisos ?? []) fr.push(['aviso', a]);
  }
  for (const m of meta.mensagens ?? []) if (m.turno === dia.turno && m.tipo === 'recusa') fr.push(['aviso', m.texto]);
  return fr;
}
function deltas(dia) {
  const ch = [];
  const d = (rot, de, para, maiorMelhor, fmt) => {
    if (de == null || para == null || Math.abs(para - de) < 0.05) return;
    ch.push(el('span', { class: `sm-delta ${(para > de) === maiorMelhor ? 'melhor' : 'pior'}` }, `${rot} ${fmt(de)} → ${fmt(para)}`));
  };
  d('Opinião pública', dia.apoio?.de, dia.apoio?.para, true, v => `${Math.round(v)}%`);
  d('Desgaste', dia.custo?.de, dia.custo?.para, false, v => num(v));
  d('Infraestrutura', dia.infra?.de, dia.infra?.para, true, v => `${Math.round(v)}%`);
  if (dia.postura?.de != null && dia.postura.de !== dia.postura.para)
    ch.push(el('span', { class: `sm-delta ${dia.postura.para > dia.postura.de ? 'pior' : 'melhor'}` }, `Postura ${POSTURAS[dia.postura.de]} → ${POSTURAS[dia.postura.para]}`));
  return ch;
}
function resultadoDoDia(meta, s) {
  const dia = s.ultimoDia;
  if (!dia) return null;
  const fr = frasesDoDia(meta, s, dia);
  const ch = deltas(dia);
  const aberto = resultadoVisto < dia.turno;
  return el('details', { class: 'sm-resultado', open: aberto, ontoggle: e => { if (!e.target.open) { resultadoVisto = dia.turno; abaOrdens(); } } },
    el('summary', {}, el('h3', { style: 'display:inline' }, `Resultado do dia ${dia.turno}`), aberto ? null : el('span', { class: 'sm-sub' }, ' (clique para rever)')),
    ch.length ? el('div', { class: 'sm-deltas' }, ...ch) : el('div', { class: 'sm-sub' }, 'Sem mudança na opinião pública, no desgaste ou na infraestrutura.'),
    fr.length ? el('ul', { class: 'sm-frases' }, ...fr.map(([c, t]) => el('li', { class: c }, t))) : el('div', { class: 'sm-sub' }, 'Nenhuma ação dos seus meios neste dia.'),
    aberto ? el('button', { class: 'sm-mini', onclick: () => { resultadoVisto = dia.turno; abaOrdens(); resumo(); } }, 'Entendido') : null);
}

// ─── Contatos ────────────────────────────────────────────────────────────────
function secaoContatos(meta, s, podeOrdenar) {
  const cs = meusContatos(meta, s);
  const ests = [...new Set(cs.flatMap(c => c.estacoes))];
  if (filtroEst !== 'todas' && !ests.includes(filtroEst)) filtroEst = 'todas';
  const vis = cs.filter(c => filtroEst === 'todas' || c.estacoes.includes(filtroEst));
  const chip = (id, rot, n) => el('button', { class: 'sm-chip', type: 'button', 'aria-pressed': String(filtroEst === id),
    onclick: () => { filtroEst = id; abaOrdens(); } }, `${rot} · ${n}`);
  return el('section', { class: 'sm-sec' },
    el('h3', {}, 'Contatos no quadro', el('small', {}, 'do mais urgente ao menos')),
    cs.length > 3 && ests.length > 1 ? el('div', { class: 'sm-filtros', role: 'group', 'aria-label': 'Filtrar por estação' },
      chip('todas', 'Todos', cs.length), ...ests.map(e => chip(e, CURTO_EST[e] ?? e, cs.filter(c => c.estacoes.includes(e)).length))) : null,
    cs.length ? el('div', { class: 'sm-contatos' }, ...vis.map(c => cartaoContato(meta, s, c, podeOrdenar)))
      : el('div', { class: 'sm-sub' }, 'Nenhum contato no quadro sob as suas estações. Patrulhar ajuda a encontrar contatos ocultos.'));
}
function cartaoContato(meta, s, c, podeOrdenar) {
  const ordem = ordemDo(c.id);
  const sel = contatoSel === c.id;
  const prazoTxt = c.hib ? (c.prazo <= 0 ? 'efeito hoje' : `efeito em ${c.prazo} d`) : (c.prazo <= 1 ? 'foge amanhã' : `foge em ${c.prazo} d`);
  const linha2 = `${ROT_AREA[c.area] ?? c.area} · ${c.estacoes.map(e => CURTO_EST[e]).join(' ou ')}${ordem ? ` · ordem: ${s.meios.find(m => m.id === ordem.meio)?.nome ?? ordem.meio} até ${ROT_ETAPA[ordem.etapaAlvo]}` : ''}`;
  return el('article', { class: `sm-contato ${c.hib ? 'hib' : 'ilicito'} ${ordem ? 'designado' : ''} ${sel ? 'sel' : ''}`, id: `ct-${c.id}` },
    el('button', { class: 'cab', type: 'button', 'aria-expanded': String(sel), onclick: () => { contatoSel = sel ? null : c.id; abaOrdens(); desenhar(); } },
      el('span', {}, c.hib ? '◆ ' : '● ', el('b', {}, c.rotulo), ` (${c.id})`),
      el('span', { class: `sm-tag ${c.prazo <= 1 ? 'urgente' : ''}` }, prazoTxt),
      el('small', {}, linha2)),
    sel ? detalheContato(meta, s, c, podeOrdenar, ordem) : null);
}
function detalheContato(meta, s, c, podeOrdenar, ordem) {
  const pv = s.previsao?.[c.id];
  if (!pv) return el('div', { class: 'sm-detalhe sm-sub' }, 'Sem dados de prévia para este contato.');
  const teto = ETAPAS.indexOf(pv.teto);
  const escolhida = etapaEscolhida[c.id] ?? ordem?.etapaAlvo ?? pv.etapaAlvo;
  const iEsc = ETAPAS.indexOf(escolhida);
  const minhas = new Set(meta.minhasEstacoes);
  const meios = pv.meios.filter(x => minhas.has(x.estacao)).map(x => {
    const m = s.meios.find(y => y.id === x.meio);
    const p = x.porEtapa.slice(0, iEsc + 1).reduce((a, b) => a * b, 1);
    return { m, p, porEtapa: x.porEtapa, est: estadoMeio(m) };
  }).filter(x => x.m).sort((a, b) => (b.est.pronto - a.est.pronto) || (b.p - a.p));
  const melhor = meios.find(x => x.est.pronto) ?? meios[0];
  const blocos = [];
  if (c.hib) {
    blocos.push(el('div', { class: 'sm-autoria', title: 'Convicção sobre quem está por trás do contato. Agir além do que ela fundamenta gera desgaste político.' },
      'Convicção de autoria', el('b', {}, el('i', { style: `width:${c.atribuicao}%` }), el('s', { style: 'left:40%' }), el('s', { style: 'left:70%' })), `${Math.round(c.atribuicao)}%`));
    blocos.push(el('div', { class: 'sm-sub' }, pv.neutraliza ? `Para frustrar esta ameaça, a ação precisa chegar à ${ROT_ETAPA[pv.neutraliza]}.` : 'Intenção ainda desconhecida: identificar o contato ajuda a esclarecer.',
      c.exigeMcm ? ' Exige navio de contramedidas de minagem.' : ''));
  } else blocos.push(el('div', { class: 'sm-sub' }, `É reprimido com a ${ROT_ETAPA[c.etapaRepressao]}. Se escapar, conta como ilícito não reprimido.`));
  // Até onde agir
  const nome = `et-${c.id}`;
  blocos.push(el('fieldset', { class: 'sm-etapas' }, el('legend', {}, 'Até onde agir'),
    ...ETAPAS.map((e, i) => {
      const fora = i > teto;
      const pE = melhor ? melhor.porEtapa.slice(0, i + 1).reduce((a, b) => a * b, 1) : 0;
      const risco = pv.riscoPorEtapa?.[e] ?? 0;
      const marca = c.hib ? (e === pv.neutraliza ? ' · frustra a ameaça' : '') : (e === c.etapaRepressao ? ' · reprime' : '');
      return el('label', { class: fora ? 'fora' : null, title: fora ? 'Além do que as regras de engajamento permitem hoje.' : AJUDA_ETAPA[e] },
        el('input', { type: 'radio', name: nome, value: e, checked: e === escolhida, disabled: fora || !podeOrdenar,
          onchange: () => { etapaEscolhida[c.id] = e; if (ordem) ordem.etapaAlvo = e; abaOrdens(); resumo(); desenhar(); } }),
        el('span', {}, `${ROT_ETAPA[e]}${marca}`, risco > 0 ? el('span', { class: 'risco' }, ` · desgaste ${risco <= 0.5 ? 'baixo' : risco <= 1.5 ? 'moderado' : 'alto'} (+${num(risco)})`) : null),
        el('span', { class: 'sm-sub' }, fora ? 'fora das regras' : melhor ? chance(pE) : ''));
    })));
  // Meios
  blocos.push(el('div', { class: 'sm-sub' }, meios.length ? `Chance de chegar à ${ROT_ETAPA[escolhida]} (cada fase só é tentada se a anterior der certo; sem contar apoios):` : 'Nenhum meio das suas estações pode responder a este contato.'));
  blocos.push(el('div', { class: 'sm-meios' }, ...meios.map(({ m, p, est }) => {
    const semAcoes = est.pronto && usadas(m.estacao) >= (s.orcamentos[m.estacao]?.n ?? 0);
    const motivo = est.motivo ?? (semAcoes ? `sem ações: ${s.orcamentos[m.estacao].n} de ${s.orcamentos[m.estacao].n} usadas no ${CURTO_EST[m.estacao]}` : null);
    const pode = podeOrdenar && est.pronto && !semAcoes && !ordem;
    return el('div', { class: `sm-meio ${pode ? '' : 'indisp'}` },
      el('span', {}, el('b', {}, m.nome), ` · ${chance(p)}`),
      est.ordem?.contato === c.id ? el('button', { class: 'sm-acao sec', type: 'button', onclick: () => cancelar(est.ordem) }, 'Cancelar')
        : est.acionavel && podeOrdenar ? el('button', { class: 'sm-acao sec', type: 'button', onclick: () => { plano.acionar.add(m.id); abaOrdens(); resumo(); } }, 'Acionar')
        : el('button', { class: 'sm-acao', type: 'button', disabled: !pode, onclick: () => designar(m, c, escolhida) }, 'Designar'),
      el('small', {}, `${CURTO_EST[m.estacao]} · ${m.classe}`, motivo ? el('span', { class: 'motivo' }, ` · ${motivo}`) : est.texto ? ` · ${est.texto}` : null));
  })));
  if (ordem) blocos.push(el('div', { class: 'sm-ok' }, `Ordem dada: ${s.meios.find(m => m.id === ordem.meio)?.nome} até a ${ROT_ETAPA[ordem.etapaAlvo]}.`));
  return el('div', { class: 'sm-detalhe' }, ...blocos);
}
function designar(m, c, etapa) {
  plano.designacoes.push({ estacao: m.estacao, meio: m.id, contato: c.id, etapaAlvo: etapa });
  anunciar(`${m.nome} designado para ${c.rotulo}, até a ${ROT_ETAPA[etapa]}.`);
  abaOrdens(); resumo(); desenhar();
}
function cancelar(ordem) {
  plano.designacoes = plano.designacoes.filter(d => d !== ordem);
  abaOrdens(); resumo(); desenhar();
}

// ─── Prontidão e patrulha ────────────────────────────────────────────────────
function secaoProntidao(meta, s) {
  const meus = s.meios.filter(m => meta.minhasEstacoes.includes(m.estacao) && !['gvi', 'centro_fusao'].includes(m.type));
  const estados = meus.map(m => ({ m, est: estadoMeio(m) }));
  const acionaveis = estados.filter(x => x.est.acionavel);
  return el('details', { class: 'sm-sec', open: meta.dia <= 2 },
    el('summary', {}, el('h3', { style: 'display:inline' }, 'Meios e prontidão'), el('span', { class: 'sm-sub' }, ` — ${estados.filter(x => x.est.pronto).length} prontos, ${acionaveis.length} em prontidão`)),
    el('div', { class: 'sm-sub' }, 'Navios em prontidão precisam ser acionados antes de sair: o navio de salvamento fica pronto hoje, a Força de Pronto Emprego amanhã e os demais em 2 dias. Meio pronto e sem contato pode patrulhar para achar contatos ocultos.'),
    acionaveis.length ? el('button', { class: 'sm-acao sec', type: 'button', onclick: () => { acionaveis.filter(x => ['sar', 'fpe'].includes(x.m.escalao)).forEach(x => plano.acionar.add(x.m.id)); abaOrdens(); resumo(); } },
      'Acionar o salvamento e a pronto emprego de todas as estações') : null,
    el('div', { class: 'sm-meios' }, ...estados.map(({ m, est }) => {
      const semAcoes = usadas(m.estacao) >= (s.orcamentos[m.estacao]?.n ?? 0);
      return el('div', { class: `sm-meio ${est.pronto ? '' : 'indisp'}` },
        el('span', {}, el('b', {}, m.nome), m.escalao ? el('span', { class: `sm-tag ${m.escalao}` }, ` ${ROT_ESC[m.escalao]}`) : null),
        est.acionavel ? el('button', { class: 'sm-acao sec', type: 'button', onclick: () => { plano.acionar.add(m.id); abaOrdens(); resumo(); } }, 'Acionar')
          : est.ordem?.patrulha ? el('button', { class: 'sm-acao sec', type: 'button', onclick: () => cancelar(est.ordem) }, 'Cancelar patrulha')
          : est.pronto && PATRULHA.includes(m.type) ? el('button', { class: 'sm-acao sec', type: 'button', disabled: semAcoes, title: semAcoes ? 'Sem ações restantes nesta estação' : 'Busca contatos ocultos na área',
              onclick: () => { plano.designacoes.push({ estacao: m.estacao, meio: m.id, patrulha: true }); abaOrdens(); resumo(); } }, 'Patrulhar') : el('span'),
        el('small', {}, `${CURTO_EST[m.estacao]} · ${m.classe}`, est.motivo ? el('span', { class: 'motivo' }, ` · ${est.motivo}`) : ` · ${est.texto}`));
    })));
}

// ─── COMPAAz ─────────────────────────────────────────────────────────────────
function painelCOMPAAz(s) {
  const areas = s.config.areasAtivas;
  const vigentes = s.apoios.map(p => `${APOIOS.find(a => a[0] === p.apoio)?.[1] ?? p.apoio} no ${ROT_AREA[p.area] ?? p.area}: ${p.concedido ? `atua dos dias ${p.vigenteDe} a ${p.vigenteAte}` : 'negado'}`);
  const out = [];
  if (s.config.apoioExterno) {
    out.push(el('details', { class: 'sm-sec', open: true },
      el('summary', {}, el('h3', { style: 'display:inline' }, 'COMPAAz · Apoio de outros órgãos')),
      el('div', { class: 'sm-sub' }, 'O pedido pode ser negado. O apoio só reforça a ação no seu campo e na área pedida.'),
      el('div', { class: 'sm-apoios' }, ...APOIOS.map(([id, rot, ajuda]) => {
        const sel = el('select', { 'aria-label': `Área para ${rot}` }, ...opcoes(areas.map(a => [a, ROT_AREA[a] ?? a])));
        const ja = plano.pedidos.some(p => p.apoio === id);
        return el('div', { class: 'sm-apoio' }, el('b', {}, rot), el('small', {}, ajuda),
          el('div', { class: 'sm-linha' }, sel, el('button', { class: 'sm-acao sec', type: 'button', disabled: ja, onclick: () => { plano.pedidos.push({ apoio: id, area: sel.value }); abaOrdens(); resumo(); } }, ja ? 'Pedido' : 'Pedir')));
      })),
      vigentes.length ? el('ul', { class: 'sm-frases' }, ...vigentes.map(v => el('li', { class: 'neutro' }, v))) : null));
  }
  const gat = s.gatilhos ?? [];
  out.push(el('details', { class: 'sm-sec', open: true },
    el('summary', {}, el('h3', { style: 'display:inline' }, 'COMPAAz · Comunicação (uma por dia)')),
    el('div', { class: 'sm-sub' }, `Ações frágeis que a desinformação pode explorar: ${gat.length || 'nenhuma'}.${s.provaDisponivel ? ` Há prova documentada disponível (${Math.round(s.provaDisponivel.atribuicao)}%).` : ''}`),
    el('div', { class: 'sm-opcoes', role: 'radiogroup', 'aria-label': 'Campanha de comunicação' },
      el('label', {}, el('input', { type: 'radio', name: 'campanha', checked: !plano.campanha, onchange: () => { plano.campanha = null; resumo(); } }), el('span', {}, 'Nenhuma hoje')),
      ...CAMPANHAS.map(([id, rot, ajuda]) => {
        const exigeProva = id === 'prova_documentada' && !s.provaDisponivel;
        return el('label', { title: exigeProva ? 'Indisponível: falta prova de uma inspeção.' : null },
          el('input', { type: 'radio', name: 'campanha', checked: plano.campanha?.tipo === id, disabled: exigeProva,
            onchange: () => { plano.campanha = { tipo: id, esclarece: gat[0] ?? null }; resumo(); } }),
          el('span', {}, rot, el('small', {}, exigeProva ? 'Indisponível agora: falta prova de uma inspeção.' : ajuda)));
      }))));
  return out;
}

// ─── Resumo fixo da jogada ───────────────────────────────────────────────────
function resumo() {
  const r = $('sm-resumo');
  const m0 = ultimo?.meta;
  if (!m0 || m0.papel !== 'azul' || m0.fase !== 'azul' || (!m0.aguardando.includes(m0.meuAssento) && !m0.enviado)) { r.replaceChildren(); return; }
  const { meta, situacao: s } = ultimo;
  const nome = id => s.meios.find(m => m.id === id)?.nome ?? id;
  const linhas = [
    ...plano.designacoes.map(d => el('li', {}, el('span', {}, d.patrulha ? `${nome(d.meio)} patrulha` : `${nome(d.meio)} → ${rotulos[d.contato] ?? d.contato} (${d.contato}), até a ${ROT_ETAPA[d.etapaAlvo]}`),
      el('button', { type: 'button', 'aria-label': 'Retirar ordem', onclick: () => cancelar(d) }, '✕'))),
    ...[...plano.acionar].map(id => el('li', {}, el('span', {}, `acionar ${nome(id)}`), el('button', { type: 'button', 'aria-label': 'Desfazer acionamento', onclick: () => { plano.acionar.delete(id); abaOrdens(); resumo(); } }, '✕'))),
    ...plano.pedidos.map((p, k) => el('li', {}, el('span', {}, `pedir ${APOIOS.find(a => a[0] === p.apoio)?.[1]} para o ${ROT_AREA[p.area] ?? p.area}`),
      el('button', { type: 'button', 'aria-label': 'Retirar pedido', onclick: () => { plano.pedidos.splice(k, 1); abaOrdens(); resumo(); } }, '✕'))),
    plano.campanha ? el('li', {}, el('span', {}, `comunicação: ${CAMPANHAS.find(c => c[0] === plano.campanha.tipo)?.[1]}`)) : null,
  ].filter(Boolean);
  const orcs = meta.minhasEstacoes.filter(e => s.orcamentos[e]).map(e => {
    const n = s.orcamentos[e].n, u = usadas(e);
    return el('span', { class: `sm-orc ${u >= n ? 'cheio' : ''}`, title: 'Ações que a estação consegue conduzir hoje' }, `${CURTO_EST[e]}: ${u} de ${n} ações`);
  });
  const urgentes = meusContatos(meta, s).filter(c => c.prazo <= 1 && !ordemDo(c.id)).length;
  r.replaceChildren(...[
    el('h3', {}, `Ordens do dia ${meta.dia}`),
    el('div', { class: 'sm-orcs' }, ...orcs),
    linhas.length ? el('ul', { class: 'sm-plano', 'aria-live': 'polite' }, ...linhas) : el('div', { class: 'sm-sub' }, 'Nenhuma ordem ainda: sem ordens, as estações ficam paradas.'),
    urgentes ? el('div', { class: 'sm-alerta' }, `${urgentes} contato(s) urgente(s) sem ordem.`) : null,
    meta.enviado ? el('div', { class: 'sm-ok' }, 'Ordens enviadas. Pode alterar e reenviar até as demais estações decidirem.') : null,
    el('button', { class: 'act-btn blue sm-enviar', type: 'button', onclick: enviarOrdens },
      meta.enviado ? 'Reenviar ordens' : meta.modalidade === 'distribuido' ? 'Enviar ordens da estação' : 'Encerrar o dia ▶'),
  ].filter(Boolean));
}
function enviarOrdens() {
  socket.emit('sm:enviar', { tipo: 'ordens', payload: {
    designacoes: plano.designacoes.map(({ estacao, meio, contato, etapaAlvo, patrulha }) => ({ estacao, meio, contato, etapaAlvo, patrulha })),
    pedidos: plano.pedidos, campanha: plano.campanha, acionar: [...plano.acionar] } });
}

// ─── Relatório de campanha ───────────────────────────────────────────────────
function relatorio(meta, s) {
  const m = s.metricas;
  const linhas = [
    ['Infraestrutura crítica preservada', `${Math.round(m.E2_infra)}%`],
    ['Ações hostis frustradas ou com autoria esclarecida', m.E1_atrib == null ? '—' : `${Math.round(100 * m.E1_atrib)}%`],
    ['Ilícitos reprimidos', `${m.ocorr_reprimidas} de ${m.n_ocorr_crim} (${Math.round(100 * (m.E5_ordem ?? 0))}%)`],
    ['Dias abaixo do limiar de conflito', `${m.E3_escalada}`],
    ['Postura máxima', POSTURAS[m.nivel_max] ?? '—'],
    ['Desgaste político final', `${num(m.E4_custopol)} de ${s.informacional.teto}`],
    ['Opinião pública ao fim', `${Math.round(m.apoio_publico_final)}%`],
    ['Apoios de outros órgãos concedidos', `${m.n_apoios_concedidos ?? 0}`],
  ];
  const ocultos = [
    ['Ações hostis do adversário', `${m.n_incidentes_hibridos} no total — você chegou a ver ${hibVistos.size}`],
    ['Embarcações inocentes tomadas por suspeitas', `${m.n_falsos_alarmes ?? 0}`],
    ['Interrupções desnecessárias da navegação', `${m.n_interrupcoes ?? 0}`],
    ['Uso de força desnecessário', `${m.n_forca_desnecessaria ?? 0}`],
    ['Danos ambientais por ação militar', `${m.n_danos_ambientais ?? 0}`],
  ];
  const tabela = (cap, ls) => el('table', {}, el('caption', { class: 'sm-sub', style: 'text-align:left' }, cap),
    ...ls.map(([a, b]) => el('tr', {}, el('th', { scope: 'row' }, a), el('td', {}, b))));
  return el('section', { class: 'sm-relatorio' },
    el('h2', {}, `Relatório de campanha: ${DESFECHO[s.desfecho] ?? s.desfecho}`),
    s.terminal ? el('div', {}, `Combate aberto: ${s.terminal.kcvPerdido ? 'o navio-capitânia adversário foi perdido' : 'o navio-capitânia adversário foi preservado'}; perdas Azuis ${s.terminal.atrito}%.`) : null,
    tabela('Resultado', linhas), tabela('O que estava oculto', ocultos),
    el('div', { class: 'sm-sub' }, 'Para o debriefing: onde a Força Azul gastou seus meios, que contatos ficaram sem resposta e que decisões custaram apoio público?'),
    el('a', { class: 'act-btn blue', href: '/sm', onclick: () => salvarSessao(null) }, 'Nova operação'));
}

// ─── Adversário (Força Vermelha) ─────────────────────────────────────────────
function lanceVermelho(meta, s, celula) {
  const v = celula ? s.vermelho : s;
  const out = [];
  const nomeInfra = id => v.infraestrutura.find(i => i.id === id)?.nome ?? id;
  const vez = meta.fase === 'vermelho' && meta.aguardando.includes(meta.meuAssento);
  out.push(el('section', { class: `sm-vez ${vez ? '' : 'aguardando'}`, id: 'sm-vez-painel' },
    el('h2', { id: 'sm-vez-titulo', tabindex: '-1' }, vez ? `Sua vez: ações hostis do dia ${meta.dia}` : 'Aguardando a Força Azul'),
    el('div', { class: 'sm-sub' }, `Área de esforço principal: ${ROT_AREA[v.areaAlvo] ?? v.areaAlvo ?? '—'} · postura Azul: ${POSTURAS[v.postura.nivel]} · opinião pública ${Math.round(v.informacional.apoio)}%`)));
  out.push(el('section', { class: 'sm-sec' }, el('h3', {}, 'Ações em curso'),
    v.acoes.filter(a => a.status === 'ativo').length ? el('ul', { class: 'sm-frases' }, ...v.acoes.filter(a => a.status === 'ativo').map(a =>
      el('li', { class: a.percebida ? 'aviso' : 'neutro' }, `${ROT_VETOR[a.vetor] ?? a.vetor} contra ${nomeInfra(a.alvo)} — efeito ${quando(a.restante)}; ${a.percebida ? `percebida pela Força Azul (autoria ${Math.round(a.atribuicao)}%)` : 'ainda não percebida'}`)))
      : el('div', { class: 'sm-sub' }, 'Nenhuma ação em curso.')));
  if (!vez) return out;
  let vetor = v.vetores[0]?.vetor;
  const alvosDe = vt => v.infraestrutura.filter(i => i.sp > 0 && v.config.areasAtivas.includes(i.area) && (v.vetores.find(x => x.vetor === vt)?.alvos ?? []).includes(i.tipo));
  const selAlvo = el('select', { 'aria-label': 'Alvo' }, ...opcoes(alvosDe(vetor).map(i => [i.id, `${i.nome} (${ROT_AREA[i.area] ?? i.area}, integridade ${i.sp}/${i.spMax})`])));
  out.push(el('section', { class: 'sm-sec' }, el('h3', {}, `Lance do dia`, el('small', {}, `até ${v.maxAcoes} ações`)),
    el('div', { class: 'sm-linha' },
      el('select', { 'aria-label': 'Modo de ação', onchange: e => { vetor = e.target.value; selAlvo.replaceChildren(...opcoes(alvosDe(vetor).map(i => [i.id, `${i.nome} (${ROT_AREA[i.area] ?? i.area}, integridade ${i.sp}/${i.spMax})`]))); } },
        ...opcoes(v.vetores.map(x => [x.vetor, x.rotulo]), vetor)), selAlvo,
      el('button', { class: 'sm-acao verm', type: 'button', disabled: planoVerm.acoes.length >= v.maxAcoes,
        onclick: () => { if (planoVerm.acoes.length < v.maxAcoes && selAlvo.value) { planoVerm.acoes.push({ vetor, alvo: selAlvo.value }); abaOrdens(); desenhar(); } } },
        planoVerm.acoes.length >= v.maxAcoes ? 'Limite atingido' : 'Adicionar')),
    el('ul', { class: 'sm-plano' }, ...planoVerm.acoes.map((a, k) => el('li', {}, el('span', {}, `${ROT_VETOR[a.vetor] ?? a.vetor} contra ${nomeInfra(a.alvo)}`),
      el('button', { type: 'button', onclick: () => { planoVerm.acoes.splice(k, 1); abaOrdens(); } }, '✕')))),
    v.lawfare ? el('label', { class: 'sm-linha' }, el('input', { type: 'checkbox', checked: planoVerm.desinformacao, onchange: e => { planoVerm.desinformacao = e.target.checked; } }), 'Campanha de desinformação',
      el('select', { onchange: e => { planoVerm.gatilho = e.target.value; } }, ...opcoes([['', 'fabricada (sem fato real)'], ...v.gatilhos.map(g => [g, `explorar a ação frágil ${g}`])], planoVerm.gatilho))) : null,
    v.empregoAbertoPermitido ? el('label', { class: 'sm-linha' }, el('input', { type: 'checkbox', onchange: e => { planoVerm.empregoAberto = e.target.checked; } }), 'Emprego aberto de meios (pode levar ao Conflito)') : null,
    el('div', { class: 'sm-linha' },
      el('button', { class: 'act-btn red', type: 'button', onclick: () => socket.emit('sm:enviar', { tipo: 'vermelho', payload: {
        acoes: planoVerm.acoes, empregoAberto: planoVerm.empregoAberto,
        desinformacao: planoVerm.desinformacao ? { gatilho: planoVerm.gatilho || null } : null } }) }, 'Enviar lance'),
      celula ? el('button', { class: 'act-btn', type: 'button', onclick: () => socket.emit('sm:enviar', { tipo: 'vermelho', payload: { motor: true } }) }, 'Vermelho pelo motor') : null)));
  return out;
}

// ─── Célula Branca ───────────────────────────────────────────────────────────
function painelCelula(meta, s) {
  const out = [...lanceVermelho(meta, s, true)];
  let tipo = 'injetar_crise';
  const campos = el('div', { class: 'sm-linha' });
  const just = el('input', { type: 'text', placeholder: 'Justificativa (obrigatória)', 'aria-label': 'Justificativa' });
  const areas = s.config.areasAtivas.map(a => [a, ROT_AREA[a] ?? a]);
  const montar = () => {
    const c = [];
    if (tipo === 'injetar_crise') c.push(el('select', { name: 'tipo' }, ...opcoes(CRISES)), el('select', { name: 'area' }, ...opcoes(areas)),
      el('input', { type: 'text', name: 'inicio', value: String(s.turno + 1), size: 3, title: 'Dia de início' }));
    if (tipo === 'injetar_evento') c.push(el('select', { name: 'evento' }, ...opcoes([['incidente_hibrido', 'Incidente híbrido'], ['dano_infra', 'Dano a infraestrutura'], ['ataque_armado', 'Ataque armado'], ['emprego_aberto', 'Emprego aberto']])),
      el('input', { type: 'text', name: 'atribuicao', value: '50', size: 3, title: 'Convicção de autoria (%)' }));
    if (tipo === 'injetar_ocorrencia') c.push(el('select', { name: 'tipo' }, ...opcoes(OCORRENCIAS)), el('select', { name: 'area' }, ...opcoes(areas)));
    if (tipo === 'ajustar_parametro') c.push(el('select', { name: 'chave' }, ...opcoes([['intensidadeHibrida', 'intensidade da ameaça'], ['areaAlvoHibrida', 'área de esforço do adversário'], ['dificuldade', 'dificuldade'], ['mostrarNumeros', 'mostrar números']])),
      el('input', { type: 'text', name: 'valor', placeholder: 'valor' }));
    if (tipo === 'transferir_area') c.push(el('select', { name: 'area' }, ...opcoes(areas)), el('select', { name: 'para' }, ...opcoes(AREAS.map(a => [a.est, ROT_EST[a.est]]))));
    if (tipo === 'anular_lance') c.push(el('select', { name: 'lanceId' }, ...opcoes((meta.lancesPendentes ?? []).map(l => [l.lance, `${l.lance}: ${l.meio} → ${l.contato ?? 'patrulha'}`]))));
    campos.replaceChildren(...c);
  };
  montar();
  const valor = n => campos.querySelector(`[name=${n}]`)?.value;
  const enviar = () => {
    let payload = {};
    if (tipo === 'injetar_crise') payload = { tipo: valor('tipo'), area: valor('area'), inicio: Number(valor('inicio')) };
    if (tipo === 'injetar_evento') payload = { evento: { tipo: valor('evento'), atribuicao: Number(valor('atribuicao')) } };
    if (tipo === 'injetar_ocorrencia') payload = { tipo: valor('tipo'), area: valor('area') };
    if (tipo === 'ajustar_parametro') { const ch = valor('chave'), v = valor('valor'); payload = { chave: ch, valor: ch === 'intensidadeHibrida' ? Number(v) : ch === 'mostrarNumeros' ? v === 'true' : v }; }
    if (tipo === 'transferir_area') payload = { area: valor('area'), para: valor('para') };
    if (tipo === 'anular_lance') payload = { lanceId: valor('lanceId') };
    socket.emit('sm:enviar', { tipo: 'celula', payload: { tipo, payload, justificativa: just.value } });
  };
  out.push(el('section', { class: 'sm-sec cb' }, el('h3', {}, 'Arbitragem'),
    el('div', { class: 'sm-sub' }, `Verdade do jogo: ${s.verdade.ocorrencias.length} ocorrências abertas (${s.verdade.conhecidos.length} no quadro Azul) · ${s.verdade.hibridos.filter(h => h.status === 'ativo').length} ações hostis ativas`),
    el('select', { 'aria-label': 'Tipo de intervenção', onchange: e => { tipo = e.target.value; montar(); } }, ...opcoes([['injetar_crise', 'Injetar crise'], ['injetar_evento', 'Injetar evento'], ['injetar_ocorrencia', 'Injetar ocorrência'],
      ['ajustar_parametro', 'Ajustar parâmetro'], ['transferir_area', 'Transferir área'], ['anular_lance', 'Anular lance Azul']], tipo)),
    campos, just, el('button', { class: 'act-btn', type: 'button', onclick: enviar }, 'Registrar intervenção'),
    el('div', {}, ...s.registroCelula.slice().reverse().map(r => el('div', { class: 'sm-msg celula' }, `Dia ${r.turno} · ${r.tipo}: ${r.justificativa}`)))));
  return out;
}

// ─── Abas Diário e Sala ──────────────────────────────────────────────────────
function abaDiario() {
  const { meta, situacao: s } = ultimo;
  const blocos = [];
  if (s.ultimoDia && meta.papel !== 'vermelho') {
    const fr = frasesDoDia(meta, s, s.ultimoDia);
    blocos.push(el('section', { class: 'sm-dia' }, el('h4', {}, `Dia ${s.ultimoDia.turno}: o que aconteceu`),
      el('div', { class: 'sm-deltas' }, ...deltas(s.ultimoDia)),
      el('ul', { class: 'sm-frases' }, ...fr.map(([c, t]) => el('li', { class: c }, t))),
      el('details', {}, el('summary', { class: 'sm-sub' }, 'Boletim de situação completo'), el('div', { class: 'sm-boletim' }, (s.ultimoDia.boletim ?? []).join('\n')))));
  }
  blocos.push(el('section', { class: 'sm-sec' }, el('h3', {}, 'Registro da sala', el('small', {}, 'do mais novo ao mais antigo')),
    ...meta.mensagens.slice().reverse().map(x => el('div', { class: `sm-msg ${x.tipo ?? ''}` }, `Dia ${x.turno} · ${x.texto.replace(/N(\d)→N(\d)/, (_, a, b) => `${POSTURAS[a]}→${POSTURAS[b]}`)}`))));
  $('aba-diario').replaceChildren(...blocos);
}
function abaSala() {
  const { meta } = ultimo;
  $('aba-sala').replaceChildren(el('section', { class: 'sm-sec' }, el('h3', {}, `Sala ${meta.codigo}`),
    ...meta.assentos.map(a => el('div', { class: 'sm-sub' }, `${ROT_EST[a.id] ?? a.rotulo}: ${a.jogador ? `${a.online ? '●' : '○'} ${a.jogador}${a.online ? '' : ' (desconectado)'}` : a.agente ? '⚙ segue a doutrina' : '– livre'}`))));
}
document.querySelectorAll('.sm-abas button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.sm-abas button').forEach(x => x.classList.toggle('ativa', x === b));
  for (const a of ['ordens', 'diario', 'sala']) $(`aba-${a}`).classList.toggle('hidden', a !== b.dataset.aba);
}));
['tg-numeros', 'tg-dn', 'tg-zee'].forEach(id => $(id).addEventListener('change', () => { if (ultimo?.situacao) { abaOrdens(); desenhar(); } }));

// ─── Carta ───────────────────────────────────────────────────────────────────
const canvas = $('sm-canvas'), ctx = canvas.getContext('2d');
canvas.width = CVS_W; canvas.height = CVS_H;
const mapa = new Image(); mapa.onload = () => desenhar(); mapa.src = '/mapa.jpeg';
initIcons(() => desenhar());
const ZEE = (() => {
  const terra = []; for (let r = 0; r < GRID_H; r++) for (let c = 0; c < GRID_W; c++) if (TERRAIN_MAP[r][c] === T_LAND) terra.push([c, r]);
  const s = new Set();
  for (let r = 0; r < GRID_H; r++) for (let c = 0; c < GRID_W; c++)
    if (TERRAIN_MAP[r][c] !== T_LAND && terra.some(([tc, tr]) => hexDist(c, r, tc, tr) <= 3)) s.add(`${c},${r}`);
  return s;
})();
const tipoOcorrencia = o => `oc_${o.tipo}`;
const tipoHibrido = h => `hx_${h.vetor}`;

function desenhar() {
  if (!ultimo?.situacao) return;
  const { meta, situacao: s } = ultimo;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, CVS_W, CVS_H);
  ctx.setTransform(zoom, 0, 0, zoom, panX, panY);
  if (mapa.complete) ctx.drawImage(mapa, 0, 0, CVS_W, CVS_H);
  const ativas = new Set(s.config.areasAtivas);
  for (const a of AREAS) {
    for (let r = a.linhas[0]; r <= a.linhas[1]; r++) for (let c = 0; c < GRID_W; c++) {
      const { x, y } = hexToPixel(c, r);
      if (!ativas.has(a.id)) drawHex(ctx, x, y, 'rgba(5,15,25,0.45)', null);
      else if ($('tg-zee').checked && ZEE.has(`${c},${r}`)) drawHex(ctx, x, y, 'rgba(0,229,255,0.07)', null);
    }
    if ($('tg-dn').checked) {
      const yTopo = hexToPixel(0, a.linhas[0]).y - HEX_H / 2;
      ctx.strokeStyle = 'rgba(255,213,79,0.55)'; ctx.setLineDash([10, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(OX - HEX_R, yTopo); ctx.lineTo(OX + HEX_R * 1.5 * GRID_W, yTopo); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,213,79,0.9)'; ctx.font = `bold ${Math.round(HEX_R * 0.42)}px Courier New`; ctx.textAlign = 'right';
      ctx.fillText(`${a.rot} · ${CURTO_EST[s.responsavelPorArea?.[a.id] ?? a.est] ?? a.est}`, OX + HEX_R * 1.5 * (GRID_W - 1), yTopo + HEX_R * 0.6);
    }
  }
  for (const i of s.infraestrutura) {
    ctx.strokeStyle = i.sp > 0 ? 'rgba(255,204,2,0.8)' : 'rgba(255,82,82,0.9)'; ctx.lineWidth = 3;
    if (i.hexes.length > 1) { ctx.beginPath(); i.hexes.forEach(([c, r], k) => { const p = hexToPixel(c, r); k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); }
    const [c, r] = i.hexes[i.tipo === 'cabo' || i.tipo === 'duto' ? Math.floor(i.hexes.length / 2) : 0];
    const p = hexToPixel(c, r);
    const w = HEX_R * 0.9, f = i.sp / i.spMax;
    ctx.fillStyle = '#050d15'; ctx.fillRect(p.x - w / 2, p.y + HEX_R * 0.55, w, 4);
    ctx.fillStyle = f > 0.6 ? '#69f0ae' : f > 0.3 ? '#ffca28' : '#ff5252'; ctx.fillRect(p.x - w / 2, p.y + HEX_R * 0.55, w * f, 4);
  }
  // Ordens do dia: linha do meio ao contato.
  if (meta.papel === 'azul') {
    const pos = id => { const o = [...s.ocorrencias, ...s.contatosHibridos].find(x => x.id === id); return o ? hexToPixel(o.col, o.row) : null; };
    ctx.strokeStyle = 'rgba(255,213,79,0.9)'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]);
    for (const d of plano.designacoes.filter(x => x.contato)) {
      const m = s.meios.find(x => x.id === d.meio), a = m && hexToPixel(m.col, m.row), b = pos(d.contato);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    ctx.setLineDash([]);
  }
  const marcas = [];
  if (meta.papel !== 'vermelho') {
    for (const o of s.ocorrencias) marcas.push({ c: o.col, r: o.row, u: { team: 'neutral', type: tipoOcorrencia(o), hp: o.turnosRestantes, maxHp: 3 }, id: o.id });
    for (const h of s.contatosHibridos) marcas.push({ c: h.col, r: h.row, u: { team: 'red', type: h.vetor ? tipoHibrido(h) : 'hx_null', hp: 100 - h.atribuicao, maxHp: 100 }, id: h.id });
    const porHex = new Map();
    for (const m of s.meios) { if (m.type === 'centro_fusao' || m.category === 'embarked') continue; const k = `${m.col},${m.row}`; (porHex.get(k) ?? porHex.set(k, []).get(k)).push(m); }
    for (const [k, ms] of porHex) { const [c, r] = k.split(',').map(Number); marcas.push({ c, r, u: { team: 'blue', type: ms[0].type, hp: 1, maxHp: 1 }, n: ms.length, dy: 0.35 }); }
  }
  const acoesV = meta.papel === 'vermelho' ? s.acoes : meta.papel === 'celula' ? s.vermelho.acoes : [];
  for (const a of acoesV.filter(x => x.status === 'ativo')) marcas.push({ c: a.col, r: a.row, u: { team: 'red', type: tipoHibrido(a), hp: a.restante, maxHp: 3 }, id: a.id, dy: -0.35 });
  const vistos = new Map();
  for (const m of marcas) {
    const k = `${m.c},${m.r}`; const n = vistos.get(k) ?? 0; vistos.set(k, n + 1);
    const p = hexToPixel(m.c, m.r);
    const dx = (n % 3 - 1) * HEX_R * 0.55 * (n ? 1 : 0), dy = (m.dy ?? 0) * HEX_R + Math.floor(n / 3) * HEX_R * 0.5;
    const sel = m.id && m.id === contatoSel;
    if (sel) { ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x + dx, p.y + dy, HEX_R * 0.7, 0, Math.PI * 2); ctx.stroke(); }
    drawUnitCounter(ctx, m.u, p.x + dx, p.y + dy, sel);
    if (m.n > 1) { ctx.fillStyle = '#ffd54f'; ctx.font = `bold ${Math.round(HEX_R * 0.32)}px Courier New`; ctx.textAlign = 'left'; ctx.fillText(`×${m.n}`, p.x + dx + HEX_R * 0.45, p.y + dy - HEX_R * 0.3); }
  }
}

// ─── Zoom, arrasto e clique na carta ─────────────────────────────────────────
function paraJogo(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: ((ev.clientX - r.left) * CVS_W / r.width - panX) / zoom, y: ((ev.clientY - r.top) * CVS_H / r.height - panY) / zoom };
}
function aplicarZoom(f, cx = CVS_W / 2, cy = CVS_H / 2) {
  const z = Math.max(1, Math.min(5, zoom * f));
  panX = cx - (cx - panX) * (z / zoom); panY = cy - (cy - panY) * (z / zoom); zoom = z;
  panX = Math.max(CVS_W * (1 - zoom), Math.min(0, panX)); panY = Math.max(CVS_H * (1 - zoom), Math.min(0, panY));
  desenhar();
}
$('zoom-in').onclick = () => aplicarZoom(1.25); $('zoom-out').onclick = () => aplicarZoom(0.8);
$('zoom-reset').onclick = () => { zoom = 1; panX = panY = 0; desenhar(); };
canvas.addEventListener('wheel', e => { e.preventDefault(); const r = canvas.getBoundingClientRect(); aplicarZoom(e.deltaY < 0 ? 1.15 : 0.87, (e.clientX - r.left) * CVS_W / r.width, (e.clientY - r.top) * CVS_H / r.height); }, { passive: false });
let arrasto = null;
canvas.addEventListener('mousedown', e => { arrasto = { x: e.clientX, y: e.clientY, px: panX, py: panY, moveu: false }; });
window.addEventListener('mouseup', () => { setTimeout(() => { arrasto = null; }, 0); });
canvas.addEventListener('mousemove', e => {
  if (arrasto && (e.buttons & 1)) {
    const r = canvas.getBoundingClientRect();
    const dx = (e.clientX - arrasto.x) * CVS_W / r.width, dy = (e.clientY - arrasto.y) * CVS_H / r.height;
    if (Math.abs(dx) + Math.abs(dy) > 4) arrasto.moveu = true;
    panX = Math.max(CVS_W * (1 - zoom), Math.min(0, arrasto.px + dx)); panY = Math.max(CVS_H * (1 - zoom), Math.min(0, arrasto.py + dy)); desenhar();
    return;
  }
  if (!ultimo?.situacao) return;
  const { x, y } = paraJogo(e), h = pixelToHex(x, y), s = ultimo.situacao;
  const aqui = [...(s.ocorrencias ?? []).filter(o => o.col === h.col && o.row === h.row).map(o => `● ${o.rotulo} — foge em ${o.turnosRestantes} d`),
                ...(s.contatosHibridos ?? []).filter(o => o.col === h.col && o.row === h.row).map(o => `◆ ${o.rotulo} — autoria ${Math.round(o.atribuicao)}%`),
                ...s.infraestrutura.filter(i => i.hexes.some(([c, r]) => c === h.col && r === h.row)).map(i => `▲ ${i.nome} — integridade ${i.sp}/${i.spMax}`),
                ...(s.meios ?? []).filter(m => m.col === h.col && m.row === h.row && m.type !== 'centro_fusao').slice(0, 4).map(m => `⚓ ${m.nome}`)];
  const tip = $('sm-tip');
  tip.textContent = `${hexLabel(h.col)}${h.row + 1} · ${T_NAME[TERRAIN_MAP[h.row][h.col]]}${aqui.length ? ' · ' + aqui.join(' · ') : ''}`;
  tip.style.display = 'block';
});
canvas.addEventListener('mouseleave', () => { $('sm-tip').style.display = 'none'; });
canvas.addEventListener('click', e => {
  if (arrasto?.moveu || !ultimo?.situacao || ultimo.meta.papel !== 'azul') return;
  const { x, y } = paraJogo(e), h = pixelToHex(x, y);
  const c = meusContatos(ultimo.meta, ultimo.situacao).find(o => o.col === h.col && o.row === h.row);
  if (!c) return;
  contatoSel = c.id; filtroEst = 'todas';
  document.querySelector('.sm-abas button[data-aba=ordens]').click();
  abaOrdens(); desenhar();
  document.getElementById(`ct-${c.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});
