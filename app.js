(() => {
  "use strict";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBIy_Y4E0srg-kk14-a4v6a1xK2TikAQjg",
    authDomain: "expansor-de-texto.firebaseapp.com",
    projectId: "expansor-de-texto",
    storageBucket: "expansor-de-texto.firebasestorage.app",
    messagingSenderId: "617450305816",
    appId: "1:617450305816:web:3f5f6a349211d130b9466d",
    measurementId: "G-6JEJFD2GVK"
  };

  let fbAuth = null;
  let fbDb = null;
  let usuarioAtual = null;
  let unsubFirestore = null;
  let ignorarProximoSnapshot = false;

  try {
    if (typeof firebase !== "undefined") {
      if (!firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      fbAuth = firebase.auth();
      fbDb = firebase.firestore();
    }
  } catch (erro) {
    console.warn("[Expansor de Texto] Firebase indisponível:", erro);
  }

  const CHAVE_LOCAL = "expandetexto_dados_v2";

  const CONFIG_PADRAO = {
    extensaoAtiva: true,
    somAtivo: true,
    volumeSom: 0.6,
    tipoSom: "clique-suave",
    modoGatilho: "imediato",
    urlDashboardExterno: "",
    tema: "claro"
  };

  const DELIMITADORES = new Set([
    " ", "\t", "\n", "\r", "\u00A0",
    ",", ".", ";", ":", "!", "?", "(", ")", "[", "]", "{", "}", "<", ">", "/", "\\", "\"", "'"
  ]);

  const GATILHOS_ESPACO = new Set([" ", "Tab", "Enter"]);

  const temChromeStorage = Boolean(
    typeof chrome !== "undefined" &&
    chrome &&
    chrome.storage &&
    chrome.storage.local
  );

  const estado = {
    config: { ...CONFIG_PADRAO },
    pastas: [],
    atalhos: [],
    pastasRecolhidas: new Set(),
    filtroTipo: "todos", // "todos" | "favoritos"
    termoBusca: "",
    pastaAtivaId: null,
    atalhoSelecionadoId: null,
    criandoNovo: false,
    favoritoNoEditor: false,
    editandoPastaId: null,
    acaoConfirmacao: null,
    dadosImportacaoPendentes: null,
    expandindoTeste: false
  };

  let audioCtx = null;
  let ultimoSomMs = 0;

  const el = {
    contadorAtalhos: document.getElementById("contadorAtalhos"),
    buscaInput: document.getElementById("buscaInput"),
    btnVoltarInicio: document.getElementById("btnVoltarInicio"),
    btnNovoAtalho: document.getElementById("btnNovoAtalho"),
    btnNovoAtalhoInicio: document.getElementById("btnNovoAtalhoInicio"),
    btnNovaPasta: document.getElementById("btnNovaPasta"),
    btnExportar: document.getElementById("btnExportar"),
    btnImportar: document.getElementById("btnImportar"),
    inputImportarArquivo: document.getElementById("inputImportarArquivo"),
    btnConfiguracoes: document.getElementById("btnConfiguracoes"),
    btnTema: document.getElementById("btnTema"),
    avisoModoLocal: document.getElementById("avisoModoLocal"),
    versaoApp: document.getElementById("versaoApp"),
    statusNuvem: document.getElementById("statusNuvem"),
    btnEntrarGoogle: document.getElementById("btnEntrarGoogle"),
    userPill: document.getElementById("userPill"),
    userAvatar: document.getElementById("userAvatar"),
    userNome: document.getElementById("userNome"),
    btnSairGoogle: document.getElementById("btnSairGoogle"),

    filtroTodos: document.getElementById("filtroTodos"),
    filtroFavoritos: document.getElementById("filtroFavoritos"),
    arvorePastas: document.getElementById("arvorePastas"),

    telaInicio: document.getElementById("telaInicio"),
    areaTeste: document.getElementById("areaTeste"),
    editorCard: document.getElementById("editorCard"),
    etiquetaModo: document.getElementById("etiquetaModo"),
    etiquetaUsos: document.getElementById("etiquetaUsos"),
    btnFavoritoEditor: document.getElementById("btnFavoritoEditor"),
    btnDuplicar: document.getElementById("btnDuplicar"),
    btnExcluir: document.getElementById("btnExcluir"),
    btnSalvar: document.getElementById("btnSalvar"),

    campoTitulo: document.getElementById("campoTitulo"),
    campoComando: document.getElementById("campoComando"),
    erroComando: document.getElementById("erroComando"),
    campoPasta: document.getElementById("campoPasta"),
    campoTexto: document.getElementById("campoTexto"),
    listaVariaveis: document.getElementById("listaVariaveis"),

    quickAtiva: document.getElementById("quickAtiva"),
    quickSom: document.getElementById("quickSom"),
    statusGatilhoCard: document.getElementById("statusGatilhoCard"),

    modalConfig: document.getElementById("modalConfig"),
    cfgExtensaoAtiva: document.getElementById("cfgExtensaoAtiva"),
    cfgSomAtivo: document.getElementById("cfgSomAtivo"),
    cfgVolumeSom: document.getElementById("cfgVolumeSom"),
    valorVolume: document.getElementById("valorVolume"),
    cfgTipoSom: document.getElementById("cfgTipoSom"),
    btnTestarSom: document.getElementById("btnTestarSom"),
    cfgModoGatilho: document.getElementById("cfgModoGatilho"),
    cfgUrlExterna: document.getElementById("cfgUrlExterna"),
    btnLimparTudo: document.getElementById("btnLimparTudo"),
    btnSalvarConfig: document.getElementById("btnSalvarConfig"),

    modalPasta: document.getElementById("modalPasta"),
    tituloModalPasta: document.getElementById("tituloModalPasta"),
    inputNomePasta: document.getElementById("inputNomePasta"),
    btnConfirmarPasta: document.getElementById("btnConfirmarPasta"),

    modalConfirmacao: document.getElementById("modalConfirmacao"),
    tituloConfirmacao: document.getElementById("tituloConfirmacao"),
    textoConfirmacao: document.getElementById("textoConfirmacao"),
    btnCancelarConfirmacao: document.getElementById("btnCancelarConfirmacao"),
    btnOkConfirmacao: document.getElementById("btnOkConfirmacao"),

    modalImportacao: document.getElementById("modalImportacao"),
    resumoImportacao: document.getElementById("resumoImportacao"),
    btnImportarMesclar: document.getElementById("btnImportarMesclar"),
    btnImportarSubstituir: document.getElementById("btnImportarSubstituir"),

    toastContainer: document.getElementById("toastContainer")
  };

  function normalizarTexto(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function gerarId(prefixo) {
    return `${prefixo}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function formatarDoisDigitos(n) {
    return String(n).padStart(2, "0");
  }

  function mostrarToast(mensagem, tipo = "padrao") {
    const toast = document.createElement("div");
    toast.className = `toast ${tipo}`;
    toast.textContent = mensagem;
    el.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  function aplicarTema(tema) {
    document.documentElement.setAttribute("data-tema", tema === "escuro" ? "escuro" : "claro");
  }

  function desbloquearAudio() {
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) audioCtx = new AudioContextClass();
      }
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
    } catch (_erro) {
      // Silencioso
    }
  }

  function tocarSom(opcoes = {}) {
    const ativo = opcoes.forcar ? true : estado.config.somAtivo;
    if (!ativo) return;
    if (!opcoes.forcar) {
      const agoraMs = Date.now();
      if (agoraMs - ultimoSomMs < 85) return;
      ultimoSomMs = agoraMs;
    }
    const volume = Math.min(1, Math.max(0, Number(opcoes.volume ?? estado.config.volumeSom ?? 0.6)));
    if (volume <= 0) return;
    const tipo = opcoes.tipo || estado.config.tipoSom || "clique-suave";

    try {
      if (typeof desbloquearAudio === "function") {
        desbloquearAudio();
      } else {
        if (!audioCtx) {
          const AudioContextClass = window.AudioContext || window.webkitAudioContext;
          if (AudioContextClass) audioCtx = new AudioContextClass();
        }
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      }
      if (!audioCtx) return;

      const agora = audioCtx.currentTime;
      const limitador = audioCtx.createDynamicsCompressor();
      limitador.threshold.setValueAtTime(-1.5, agora);
      limitador.knee.setValueAtTime(4, agora);
      limitador.ratio.setValueAtTime(12, agora);
      limitador.connect(audioCtx.destination);

      if (tipo === "tecla-mecanica") {
        const duracao = 0.055;
        const tamanhoBuffer = Math.floor(audioCtx.sampleRate * duracao);
        const buffer = audioCtx.createBuffer(1, tamanhoBuffer, audioCtx.sampleRate);
        const dados = buffer.getChannelData(0);
        for (let i = 0; i < tamanhoBuffer; i++) {
          const t = i / audioCtx.sampleRate;
          const envelope = Math.exp(-t / 0.011);
          dados[i] = (Math.random() * 2 - 1) * envelope * (t < 0.005 ? 1.8 : 1.0);
        }
        const fonte = audioCtx.createBufferSource();
        fonte.buffer = buffer;
        const filtro = audioCtx.createBiquadFilter();
        filtro.type = "bandpass";
        filtro.frequency.setValueAtTime(2200, agora);
        filtro.Q.setValueAtTime(0.95, agora);
        const ganho = audioCtx.createGain();
        ganho.gain.setValueAtTime(volume * 2.8, agora);
        ganho.gain.exponentialRampToValueAtTime(0.001, agora + duracao);
        fonte.connect(filtro);
        filtro.connect(ganho);
        ganho.connect(limitador);
        fonte.start(agora);
        return;
      }

      if (tipo === "bip-curto") {
        const osc = audioCtx.createOscillator();
        const ganho = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(980, agora);
        osc.frequency.exponentialRampToValueAtTime(720, agora + 0.075);
        ganho.gain.setValueAtTime(volume * 1.9, agora);
        ganho.gain.exponentialRampToValueAtTime(0.001, agora + 0.08);
        osc.connect(ganho);
        ganho.connect(limitador);
        osc.start(agora);
        osc.stop(agora + 0.085);
        return;
      }

      if (tipo === "pop-cristal") {
        const osc = audioCtx.createOscillator();
        const ganho = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, agora);
        osc.frequency.exponentialRampToValueAtTime(1260, agora + 0.065);
        ganho.gain.setValueAtTime(volume * 2.2, agora);
        ganho.gain.exponentialRampToValueAtTime(0.001, agora + 0.11);
        osc.connect(ganho);
        ganho.connect(limitador);
        osc.start(agora);
        osc.stop(agora + 0.115);
        return;
      }

      // Padrão: "clique-suave" (alto, limpo e nítido)
      const osc = audioCtx.createOscillator();
      const filtro = audioCtx.createBiquadFilter();
      const ganho = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1050, agora);
      osc.frequency.exponentialRampToValueAtTime(240, agora + 0.036);
      filtro.type = "lowpass";
      filtro.frequency.setValueAtTime(3800, agora);
      ganho.gain.setValueAtTime(volume * 2.4, agora);
      ganho.gain.exponentialRampToValueAtTime(0.001, agora + 0.04);
      osc.connect(filtro);
      filtro.connect(ganho);
      ganho.connect(limitador);
      osc.start(agora);
      osc.stop(agora + 0.042);
    } catch (_erro) {
      // Silencioso
    }
  }

  async function carregarDados() {
    if (temChromeStorage) {
      el.avisoModoLocal.hidden = true;
      const dados = await chrome.storage.local.get(["config", "pastas", "atalhos"]);
      estado.config = { ...CONFIG_PADRAO, ...(dados.config || {}) };
      estado.pastas = Array.isArray(dados.pastas) && dados.pastas.length > 0
        ? dados.pastas
        : [{ id: "geral", nome: "GERAL", ordem: 1 }];
      estado.atalhos = Array.isArray(dados.atalhos) ? dados.atalhos : [];
    } else {
      el.avisoModoLocal.hidden = false;
      try {
        const salvo = localStorage.getItem(CHAVE_LOCAL);
        if (salvo) {
          const parsed = JSON.parse(salvo);
          estado.config = { ...CONFIG_PADRAO, ...(parsed.config || {}) };
          estado.pastas = Array.isArray(parsed.pastas) && parsed.pastas.length > 0
            ? parsed.pastas
            : [{ id: "geral", nome: "GERAL", ordem: 1 }];
          estado.atalhos = Array.isArray(parsed.atalhos) ? parsed.atalhos : [];
        } else {
          estado.config = { ...CONFIG_PADRAO };
          estado.pastas = [{ id: "geral", nome: "GERAL", ordem: 1 }];
          estado.atalhos = [];
          await salvarDados();
        }
      } catch (_erro) {
        estado.config = { ...CONFIG_PADRAO };
        estado.pastas = [{ id: "geral", nome: "GERAL", ordem: 1 }];
        estado.atalhos = [];
      }
    }

    aplicarTema(estado.config.tema);
    atualizarControlesRapidos();
  }

  function notificarExtensao(pacote) {
    try {
      window.postMessage({
        origem: "EXPANSOR_SITE",
        tipo: "SINCRONIZAR_EXTENSAO",
        dados: pacote
      }, "*");
    } catch (_erro) {}
  }

  window.addEventListener("message", (evento) => {
    if (evento.source !== window) return;
    const msg = evento.data;
    if (msg && msg.origem === "EXPANSOR_EXTENSAO" && msg.tipo === "PEDIR_SINCRONIZACAO") {
      notificarExtensao({
        config: estado.config,
        pastas: estado.pastas,
        atalhos: estado.atalhos
      });
    }
  });

  function atualizarStatusNuvem(texto) {
    if (!el.statusNuvem) return;
    if (!texto) {
      el.statusNuvem.hidden = true;
      return;
    }
    el.statusNuvem.textContent = texto;
    el.statusNuvem.hidden = false;
  }

  async function salvarDados() {
    const pacote = {
      config: estado.config,
      pastas: estado.pastas,
      atalhos: estado.atalhos
    };

    if (temChromeStorage) {
      await chrome.storage.local.set(pacote);
    } else {
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify(pacote));
    }

    notificarExtensao(pacote);

    if (fbDb && usuarioAtual) {
      try {
        atualizarStatusNuvem("Salvando...");
        ignorarProximoSnapshot = true;
        await fbDb.collection("usuarios").doc(usuarioAtual.uid).set({
          ...pacote,
          atualizadoEm: new Date().toISOString()
        });
        atualizarStatusNuvem("Salvo na nuvem");
      } catch (erro) {
        console.error("[Expansor de Texto] Erro ao salvar no Firestore:", erro);
        atualizarStatusNuvem("Erro na nuvem");
        mostrarToast("Erro ao salvar na nuvem.", "erro");
      } finally {
        setTimeout(() => { ignorarProximoSnapshot = false; }, 350);
      }
    }
  }

  function iniciarSincronizacaoUsuario(user) {
    if (unsubFirestore) {
      unsubFirestore();
      unsubFirestore = null;
    }
    usuarioAtual = user;

    if (!user) {
      el.btnEntrarGoogle.hidden = false;
      el.userPill.hidden = true;
      el.avisoModoLocal.hidden = temChromeStorage;
      atualizarStatusNuvem("");
      return;
    }

    el.btnEntrarGoogle.hidden = true;
    el.userPill.hidden = false;
    el.avisoModoLocal.hidden = true;
    el.userNome.textContent = (user.displayName || user.email || "Conta").split(" ")[0];
    if (user.photoURL) {
      el.userAvatar.src = user.photoURL;
      el.userAvatar.hidden = false;
    } else {
      el.userAvatar.hidden = true;
    }

    if (!fbDb) return;
    atualizarStatusNuvem("Sincronizando...");

    const docRef = fbDb.collection("usuarios").doc(user.uid);
    unsubFirestore = docRef.onSnapshot(async (snap) => {
      if (ignorarProximoSnapshot) return;

      if (!snap.exists) {
        // Primeiro login: sobe os atalhos locais atuais automaticamente
        await salvarDados();
        atualizarStatusNuvem("Salvo na nuvem");
        return;
      }

      const dados = snap.data() || {};
      estado.config = { ...CONFIG_PADRAO, ...(dados.config || estado.config) };
      estado.pastas = Array.isArray(dados.pastas) && dados.pastas.length > 0
        ? dados.pastas
        : [{ id: "geral", nome: "GERAL", ordem: 1 }];
      estado.atalhos = Array.isArray(dados.atalhos) ? dados.atalhos : [];

      const pacote = {
        config: estado.config,
        pastas: estado.pastas,
        atalhos: estado.atalhos
      };
      if (temChromeStorage) {
        await chrome.storage.local.set(pacote);
      } else {
        localStorage.setItem(CHAVE_LOCAL, JSON.stringify(pacote));
      }
      notificarExtensao(pacote);
      aplicarTema(estado.config.tema);
      renderizarTudo();
      atualizarStatusNuvem("Salvo na nuvem");
    }, (erro) => {
      console.error("[Expansor de Texto] Erro no listener:", erro);
      atualizarStatusNuvem("Sem conexão");
    });
  }

  function atualizarControlesRapidos() {
    el.quickAtiva.checked = Boolean(estado.config.extensaoAtiva);
    el.quickSom.checked = Boolean(estado.config.somAtivo);
    el.statusGatilhoCard.textContent = estado.config.modoGatilho === "espaco"
      ? "Gatilho: Após Espaço / Tab / Enter"
      : "Gatilho: Imediato";
  }

  function atualizarContador() {
    const total = estado.atalhos.length;
    el.contadorAtalhos.textContent = `${total} ${total === 1 ? "atalho" : "atalhos"}`;
  }

  function obterPastasOrdenadas() {
    return estado.pastas.slice().sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
  }

  function renderizarSelectPastas() {
    const atual = el.campoPasta.value;
    el.campoPasta.innerHTML = "";
    obterPastasOrdenadas().forEach((pasta) => {
      const opt = document.createElement("option");
      opt.value = pasta.id;
      opt.textContent = pasta.nome;
      el.campoPasta.appendChild(opt);
    });
    if (atual && estado.pastas.some((p) => p.id === atual)) {
      el.campoPasta.value = atual;
    }
  }

  function filtrarAtalhosPorPasta(pastaId) {
    const termo = normalizarTexto(estado.termoBusca).trim();
    return estado.atalhos.filter((item) => {
      if (item.pastaId !== pastaId) return false;
      if (estado.filtroTipo === "favoritos" && !item.favorito) return false;
      if (!termo) return true;
      return (
        normalizarTexto(item.titulo).includes(termo) ||
        normalizarTexto(item.comando).includes(termo) ||
        normalizarTexto(item.texto).includes(termo)
      );
    });
  }

  function renderizarArvore() {
    el.filtroTodos.classList.toggle("ativo", estado.filtroTipo === "todos");
    el.filtroFavoritos.classList.toggle("ativo", estado.filtroTipo === "favoritos");
    el.arvorePastas.innerHTML = "";

    obterPastasOrdenadas().forEach((pasta) => {
      const bloco = document.createElement("div");
      bloco.className = "pasta-bloco";

      const cabecalho = document.createElement("div");
      cabecalho.className = "pasta-cabecalho";

      const esq = document.createElement("div");
      esq.className = "pasta-esquerda";

      const icone = document.createElement("span");
      icone.className = "pasta-icone";
      icone.textContent = "📁";

      const nome = document.createElement("span");
      nome.className = "pasta-nome";
      nome.textContent = pasta.nome;

      esq.appendChild(icone);
      esq.appendChild(nome);

      const acoes = document.createElement("div");
      acoes.className = "pasta-acoes";

      const btnAddPasta = document.createElement("button");
      btnAddPasta.type = "button";
      btnAddPasta.className = "btn-mini";
      btnAddPasta.title = `Novo atalho em ${pasta.nome}`;
      btnAddPasta.textContent = "+";
      btnAddPasta.addEventListener("click", (ev) => {
        ev.stopPropagation();
        iniciarNovoAtalho(pasta.id);
      });

      const btnRenomear = document.createElement("button");
      btnRenomear.type = "button";
      btnRenomear.className = "btn-mini";
      btnRenomear.title = "Renomear pasta";
      btnRenomear.textContent = "✎";
      btnRenomear.addEventListener("click", (ev) => {
        ev.stopPropagation();
        abrirModalPasta(pasta);
      });

      const btnExcluir = document.createElement("button");
      btnExcluir.type = "button";
      btnExcluir.className = "btn-mini";
      btnExcluir.title = "Excluir pasta";
      btnExcluir.textContent = "✕";
      btnExcluir.addEventListener("click", (ev) => {
        ev.stopPropagation();
        confirmarExclusaoPasta(pasta);
      });

      const recolhida = estado.pastasRecolhidas.has(pasta.id);
      const chevron = document.createElement("span");
      chevron.className = "btn-mini";
      chevron.textContent = recolhida ? "▸" : "▾";

      acoes.appendChild(btnAddPasta);
      acoes.appendChild(btnRenomear);
      acoes.appendChild(btnExcluir);
      acoes.appendChild(chevron);

      cabecalho.appendChild(esq);
      cabecalho.appendChild(acoes);
      cabecalho.addEventListener("click", () => {
        estado.pastaAtivaId = pasta.id;
        if (estado.pastasRecolhidas.has(pasta.id)) {
          estado.pastasRecolhidas.delete(pasta.id);
        } else {
          estado.pastasRecolhidas.add(pasta.id);
        }
        renderizarArvore();
      });

      bloco.appendChild(cabecalho);

      if (!recolhida) {
        const ul = document.createElement("ul");
        ul.className = "pasta-itens";
        const itens = filtrarAtalhosPorPasta(pasta.id);

        if (itens.length === 0) {
          const liVazio = document.createElement("li");
          if (estado.termoBusca || estado.filtroTipo === "favoritos") {
            liVazio.className = "pasta-vazia";
            liVazio.textContent = "Nenhum atalho aqui.";
          } else {
            const btnVazio = document.createElement("button");
            btnVazio.type = "button";
            btnVazio.className = "pasta-vazia-btn";
            btnVazio.textContent = "Pasta vazia. Clique em + para criar.";
            btnVazio.addEventListener("click", () => iniciarNovoAtalho(pasta.id));
            liVazio.appendChild(btnVazio);
          }
          ul.appendChild(liVazio);
        } else {
          itens.forEach((item) => {
            const li = document.createElement("li");
            li.className = "item-atalho";
            if (!estado.criandoNovo && item.id === estado.atalhoSelecionadoId) {
              li.classList.add("selecionado");
            }

            const tituloWrap = document.createElement("div");
            tituloWrap.className = "atalho-titulo-wrap";

            const titulo = document.createElement("span");
            titulo.className = "atalho-titulo";
            titulo.textContent = item.titulo || "(Sem título)";
            tituloWrap.appendChild(titulo);

            if (item.favorito) {
              const star = document.createElement("span");
              star.className = "estrela-mini";
              star.textContent = "★";
              tituloWrap.appendChild(star);
            }

            const chip = document.createElement("span");
            chip.className = "chip-comando";
            chip.textContent = item.comando;

            li.appendChild(tituloWrap);
            li.appendChild(chip);
            li.addEventListener("click", () => selecionarAtalho(item.id));
            ul.appendChild(li);
          });
        }

        bloco.appendChild(ul);
      }

      el.arvorePastas.appendChild(bloco);
    });
  }

  function mostrarTelaInicio() {
    estado.criandoNovo = false;
    estado.atalhoSelecionadoId = null;
    el.editorCard.hidden = true;
    el.telaInicio.hidden = false;
    renderizarArvore();
  }

  function atualizarBotaoFavoritoEditor() {
    el.btnFavoritoEditor.classList.toggle("ativa", estado.favoritoNoEditor);
    el.btnFavoritoEditor.textContent = estado.favoritoNoEditor ? "★" : "☆";
  }

  function validarComandoEmTempoReal() {
    const cmd = el.campoComando.value.trim();
    if (!cmd) {
      el.erroComando.textContent = "Informe um comando (ex.: *ap).";
      el.erroComando.hidden = false;
      return false;
    }

    const duplicado = estado.atalhos.find(
      (item) => item.comando.toLowerCase() === cmd.toLowerCase() && (estado.criandoNovo || item.id !== estado.atalhoSelecionadoId)
    );

    if (duplicado) {
      el.erroComando.textContent = `Já existe "${cmd}" (${duplicado.titulo}).`;
      el.erroComando.hidden = false;
      return false;
    }

    el.erroComando.hidden = true;
    return true;
  }

  function selecionarAtalho(id) {
    const item = estado.atalhos.find((a) => a.id === id);
    if (!item) return;

    estado.criandoNovo = false;
    estado.atalhoSelecionadoId = item.id;
    estado.pastaAtivaId = item.pastaId || null;
    estado.favoritoNoEditor = Boolean(item.favorito);

    el.telaInicio.hidden = true;
    el.editorCard.hidden = false;
    el.etiquetaModo.textContent = "Editar atalho";
    const qtd = Number(item.usos) || 0;
    el.etiquetaUsos.textContent = `${qtd} ${qtd === 1 ? "uso" : "usos"}`;
    el.btnDuplicar.hidden = false;
    el.btnExcluir.hidden = false;

    el.campoTitulo.value = item.titulo || "";
    el.campoComando.value = item.comando || "";
    renderizarSelectPastas();
    el.campoPasta.value = estado.pastas.some((p) => p.id === item.pastaId)
      ? item.pastaId
      : (estado.pastas[0] ? estado.pastas[0].id : "geral");
    el.campoTexto.value = item.texto || "";

    atualizarBotaoFavoritoEditor();
    validarComandoEmTempoReal();
    renderizarArvore();
  }

  function iniciarNovoAtalho(pastaIdPreferida = null) {
    estado.criandoNovo = true;
    estado.atalhoSelecionadoId = null;
    estado.favoritoNoEditor = false;

    const pastaAlvo = (typeof pastaIdPreferida === "string" && pastaIdPreferida)
      ? pastaIdPreferida
      : (estado.pastaAtivaId && estado.pastas.some((p) => p.id === estado.pastaAtivaId)
          ? estado.pastaAtivaId
          : (estado.pastas[0] ? estado.pastas[0].id : ""));
    if (pastaAlvo) estado.pastaAtivaId = pastaAlvo;

    el.telaInicio.hidden = true;
    el.editorCard.hidden = false;
    el.etiquetaModo.textContent = "Novo atalho";
    el.etiquetaUsos.textContent = "0 usos";
    el.btnDuplicar.hidden = true;
    el.btnExcluir.hidden = true;

    el.campoTitulo.value = "";
    el.campoComando.value = "";
    renderizarSelectPastas();
    if (pastaAlvo) el.campoPasta.value = pastaAlvo;
    el.campoTexto.value = "";
    el.erroComando.hidden = true;

    atualizarBotaoFavoritoEditor();
    renderizarArvore();
    el.campoTitulo.focus();
  }

  async function salvarAtalhoAtual() {
    const titulo = el.campoTitulo.value.trim();
    const comando = el.campoComando.value.trim();
    const pastaId = el.campoPasta.value || (estado.pastas[0] ? estado.pastas[0].id : "geral");
    const texto = el.campoTexto.value;

    if (!titulo) {
      mostrarToast("Informe o nome do atalho.", "erro");
      el.campoTitulo.focus();
      return;
    }

    if (!validarComandoEmTempoReal()) {
      mostrarToast("Corrija o comando antes de salvar.", "erro");
      el.campoComando.focus();
      return;
    }

    if (estado.criandoNovo || !estado.atalhoSelecionadoId) {
      const novo = {
        id: gerarId("atalho"),
        titulo,
        comando,
        texto,
        pastaId,
        favorito: estado.favoritoNoEditor,
        usos: 0,
        criadoEm: new Date().toISOString()
      };
      estado.atalhos.unshift(novo);
      await salvarDados();
      estado.criandoNovo = false;
      estado.atalhoSelecionadoId = novo.id;
      renderizarTudo();
      selecionarAtalho(novo.id);
      mostrarToast("Atalho salvo!", "sucesso");
    } else {
      const idx = estado.atalhos.findIndex((a) => a.id === estado.atalhoSelecionadoId);
      if (idx === -1) return;
      estado.atalhos[idx] = {
        ...estado.atalhos[idx],
        titulo,
        comando,
        texto,
        pastaId,
        favorito: estado.favoritoNoEditor
      };
      await salvarDados();
      renderizarTudo();
      mostrarToast("Alterações salvas!", "sucesso");
    }
  }

  async function duplicarAtalhoAtual() {
    if (estado.criandoNovo || !estado.atalhoSelecionadoId) return;
    const original = estado.atalhos.find((a) => a.id === estado.atalhoSelecionadoId);
    if (!original) return;

    let cmdNovo = `${original.comando}-copia`;
    let n = 2;
    while (estado.atalhos.some((a) => a.comando === cmdNovo)) {
      cmdNovo = `${original.comando}-copia${n}`;
      n++;
    }

    const copia = {
      ...original,
      id: gerarId("atalho"),
      titulo: `${original.titulo} (Cópia)`,
      comando: cmdNovo,
      usos: 0,
      criadoEm: new Date().toISOString()
    };

    estado.atalhos.unshift(copia);
    await salvarDados();
    renderizarTudo();
    selecionarAtalho(copia.id);
    mostrarToast("Atalho duplicado!", "sucesso");
  }

  function confirmarExclusaoAtalho() {
    if (!estado.atalhoSelecionadoId) return;
    const item = estado.atalhos.find((a) => a.id === estado.atalhoSelecionadoId);
    if (!item) return;

    abrirModalConfirmacao(
      "Excluir atalho",
      `Excluir "${item.titulo}" (${item.comando})?`,
      async () => {
        estado.atalhos = estado.atalhos.filter((a) => a.id !== item.id);
        await salvarDados();
        mostrarTelaInicio();
        atualizarContador();
        mostrarToast("Atalho excluído.", "sucesso");
      }
    );
  }

  function abrirModal(id) {
    document.getElementById(id).hidden = false;
  }

  function fecharModal(id) {
    document.getElementById(id).hidden = true;
  }

  function abrirModalConfirmacao(titulo, texto, callback) {
    el.tituloConfirmacao.textContent = titulo;
    el.textoConfirmacao.textContent = texto;
    estado.acaoConfirmacao = callback;
    abrirModal("modalConfirmacao");
  }

  function abrirModalPasta(pasta = null) {
    estado.editandoPastaId = pasta ? pasta.id : null;
    el.tituloModalPasta.textContent = pasta ? "Renomear pasta" : "Nova pasta";
    el.inputNomePasta.value = pasta ? pasta.nome : "";
    abrirModal("modalPasta");
    setTimeout(() => el.inputNomePasta.focus(), 20);
  }

  async function salvarPastaModal() {
    const nome = el.inputNomePasta.value.trim();
    if (!nome) {
      mostrarToast("Digite um nome para a pasta.", "erro");
      return;
    }

    if (estado.editandoPastaId) {
      const idx = estado.pastas.findIndex((p) => p.id === estado.editandoPastaId);
      if (idx !== -1) estado.pastas[idx] = { ...estado.pastas[idx], nome };
      mostrarToast("Pasta renomeada!", "sucesso");
    } else {
      const novaPastaId = gerarId("pasta");
      estado.pastas.push({
        id: novaPastaId,
        nome,
        ordem: estado.pastas.length + 1
      });
      estado.pastaAtivaId = novaPastaId;
      mostrarToast("Pasta criada!", "sucesso");
    }

    await salvarDados();
    fecharModal("modalPasta");
    renderizarTudo();
  }

  function confirmarExclusaoPasta(pasta) {
    if (estado.pastas.length <= 1) {
      mostrarToast("Mantenha pelo menos uma pasta.", "erro");
      return;
    }
    const destino = estado.pastas.find((p) => p.id !== pasta.id);
    const qtd = estado.atalhos.filter((a) => a.pastaId === pasta.id).length;
    const msg = qtd > 0
      ? `Mover os ${qtd} atalho(s) de "${pasta.nome}" para "${destino.nome}" e excluir a pasta?`
      : `Excluir a pasta "${pasta.nome}"?`;

    abrirModalConfirmacao("Excluir pasta", msg, async () => {
      estado.atalhos = estado.atalhos.map((a) =>
        a.pastaId === pasta.id ? { ...a, pastaId: destino.id } : a
      );
      estado.pastas = estado.pastas.filter((p) => p.id !== pasta.id);
      await salvarDados();
      renderizarTudo();
      mostrarToast("Pasta excluída.", "sucesso");
    });
  }

  async function resolverVariaveis(textoBruto) {
    let texto = textoBruto || "";
    const agora = new Date();
    const data = `${formatarDoisDigitos(agora.getDate())}/${formatarDoisDigitos(agora.getMonth() + 1)}/${agora.getFullYear()}`;
    const hora = `${formatarDoisDigitos(agora.getHours())}:${formatarDoisDigitos(agora.getMinutes())}`;
    const dataHora = `${data} ${hora}`;

    texto = texto.replace(/\{data\}/g, data);
    texto = texto.replace(/\{hora\}/g, hora);
    texto = texto.replace(/\{datahora\}/g, dataHora);

    if (texto.includes("{clipboard}")) {
      let conteudo = "";
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          conteudo = await navigator.clipboard.readText();
        }
      } catch (_erro) {
        conteudo = "";
      }
      texto = texto.replace(/\{clipboard\}/g, conteudo || "");
    }

    let offsetCursor = null;
    const idx = texto.indexOf("{cursor}");
    if (idx !== -1) {
      offsetCursor = idx;
      texto = texto.replace(/\{cursor\}/g, "");
    }

    return { textoFinal: texto, offsetCursor };
  }

  function inserirTagNoEditor(tag) {
    const ta = el.campoTexto;
    const inicio = ta.selectionStart ?? ta.value.length;
    const fim = ta.selectionEnd ?? ta.value.length;
    ta.setRangeText(tag, inicio, fim, "end");
    ta.focus();
  }

  function encontrarAtalhoTeste(textoAntes) {
    let inicioToken = textoAntes.length;
    while (inicioToken > 0) {
      if (DELIMITADORES.has(textoAntes[inicioToken - 1])) break;
      inicioToken--;
    }
    const token = textoAntes.slice(inicioToken);
    if (!token) return null;

    const ordenados = estado.atalhos.slice().sort((a, b) => b.comando.length - a.comando.length);
    for (const item of ordenados) {
      if (token.toLowerCase() === item.comando.toLowerCase()) return item;
    }
    return null;
  }

  async function expandirNaAreaTeste(item, sufixo) {
    estado.expandindoTeste = true;
    try {
      const ta = el.areaTeste;
      const fim = ta.selectionStart;
      const inicio = fim - item.comando.length;
      if (inicio < 0) return;

      const { textoFinal, offsetCursor } = await resolverVariaveis(item.texto);
      const inserir = textoFinal + sufixo;
      ta.setRangeText(inserir, inicio, fim, "end");
      const pos = offsetCursor !== null ? inicio + offsetCursor : inicio + inserir.length;
      ta.setSelectionRange(pos, pos);
      tocarSom();
    } finally {
      setTimeout(() => {
        estado.expandindoTeste = false;
      }, 0);
    }
  }

  function abrirModalConfiguracoes() {
    el.cfgExtensaoAtiva.checked = Boolean(estado.config.extensaoAtiva);
    el.cfgSomAtivo.checked = Boolean(estado.config.somAtivo);
    const vol = Number(estado.config.volumeSom ?? 0.6);
    el.cfgVolumeSom.value = String(vol);
    el.valorVolume.textContent = `${Math.round(vol * 100)}%`;
    el.cfgTipoSom.value = estado.config.tipoSom || "clique-suave";
    el.cfgModoGatilho.value = estado.config.modoGatilho || "imediato";
    el.cfgUrlExterna.value = estado.config.urlDashboardExterno || "";
    abrirModal("modalConfig");
  }

  async function salvarConfiguracoesModal() {
    estado.config = {
      ...estado.config,
      extensaoAtiva: el.cfgExtensaoAtiva.checked,
      somAtivo: el.cfgSomAtivo.checked,
      volumeSom: Number(el.cfgVolumeSom.value),
      tipoSom: el.cfgTipoSom.value,
      modoGatilho: el.cfgModoGatilho.value,
      urlDashboardExterno: el.cfgUrlExterna.value.trim()
    };
    await salvarDados();
    atualizarControlesRapidos();
    fecharModal("modalConfig");
    mostrarToast("Configurações salvas!", "sucesso");
  }

  function exportarJson() {
    const agora = new Date();
    const nomeArquivo = `expandetexto-backup-${agora.getFullYear()}-${formatarDoisDigitos(agora.getMonth() + 1)}-${formatarDoisDigitos(agora.getDate())}.json`;
    const conteudo = JSON.stringify({
      config: estado.config,
      pastas: estado.pastas,
      atalhos: estado.atalhos
    }, null, 2);
    const blob = new Blob([conteudo], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeArquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    mostrarToast("Backup exportado!", "sucesso");
  }

  function tratarArquivoImportado(ev) {
    const arquivo = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!arquivo) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      try {
        const dados = JSON.parse(String(leitor.result || ""));
        if (!dados || !Array.isArray(dados.atalhos)) {
          mostrarToast("Arquivo JSON inválido.", "erro");
          return;
        }
        estado.dadosImportacaoPendentes = dados;
        el.resumoImportacao.textContent = `O arquivo contém ${dados.atalhos.length} atalho(s).`;
        abrirModal("modalImportacao");
      } catch (_erro) {
        mostrarToast("Erro ao ler o arquivo JSON.", "erro");
      }
    };
    leitor.readAsText(arquivo, "utf-8");
  }

  async function aplicarImportacao(modo) {
    const dados = estado.dadosImportacaoPendentes;
    if (!dados) return;

    if (modo === "substituir") {
      estado.config = { ...CONFIG_PADRAO, ...(dados.config || estado.config) };
      estado.pastas = Array.isArray(dados.pastas) && dados.pastas.length > 0
        ? dados.pastas
        : [{ id: "geral", nome: "GERAL", ordem: 1 }];
      estado.atalhos = dados.atalhos;
    } else {
      const idsPastas = new Set(estado.pastas.map((p) => p.id));
      if (Array.isArray(dados.pastas)) {
        dados.pastas.forEach((p) => {
          if (p && p.id && !idsPastas.has(p.id)) {
            estado.pastas.push(p);
            idsPastas.add(p.id);
          }
        });
      }
      const cmds = new Set(estado.atalhos.map((a) => a.comando));
      dados.atalhos.forEach((a) => {
        if (a && a.comando && !cmds.has(a.comando)) {
          estado.atalhos.push({ ...a, id: a.id || gerarId("atalho") });
          cmds.add(a.comando);
        }
      });
    }

    estado.dadosImportacaoPendentes = null;
    await salvarDados();
    aplicarTema(estado.config.tema);
    fecharModal("modalImportacao");
    renderizarTudo();
    mostrarToast("Importação concluída!", "sucesso");
  }

  function renderizarTudo() {
    atualizarContador();
    renderizarSelectPastas();
    renderizarArvore();
    atualizarControlesRapidos();
  }

  function aplicarParametrosUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("novo") === "1") {
      iniciarNovoAtalho();
      return;
    }
    const editarId = params.get("editar");
    if (editarId && estado.atalhos.some((a) => a.id === editarId)) {
      selecionarAtalho(editarId);
    } else {
      mostrarTelaInicio();
    }
  }

  function ligarEventos() {
    if (el.btnEntrarGoogle && fbAuth) {
      el.btnEntrarGoogle.addEventListener("click", async () => {
        try {
          const provider = new firebase.auth.GoogleAuthProvider();
          await fbAuth.signInWithPopup(provider);
          mostrarToast("Conectado à sua conta Google!", "sucesso");
        } catch (erro) {
          console.error("[Expansor de Texto] Erro login Google:", erro);
          mostrarToast("Não foi possível entrar. Verifique o domínio autorizado no Firebase.", "erro");
        }
      });
    }

    if (el.btnSairGoogle && fbAuth) {
      el.btnSairGoogle.addEventListener("click", async () => {
        await fbAuth.signOut();
        mostrarToast("Você saiu da conta.", "padrao");
      });
    }

    if (fbAuth) {
      fbAuth.onAuthStateChanged((user) => {
        iniciarSincronizacaoUsuario(user);
      });
    }

    el.btnVoltarInicio.addEventListener("click", mostrarTelaInicio);
    el.buscaInput.addEventListener("input", () => {
      estado.termoBusca = el.buscaInput.value;
      renderizarArvore();
    });

    el.filtroTodos.addEventListener("click", () => {
      estado.filtroTipo = "todos";
      renderizarArvore();
    });
    el.filtroFavoritos.addEventListener("click", () => {
      estado.filtroTipo = "favoritos";
      renderizarArvore();
    });

    el.btnNovoAtalho.addEventListener("click", () => iniciarNovoAtalho());
    el.btnNovoAtalhoInicio.addEventListener("click", () => iniciarNovoAtalho());
    el.btnNovaPasta.addEventListener("click", () => abrirModalPasta(null));
    el.btnExportar.addEventListener("click", exportarJson);
    el.btnImportar.addEventListener("click", () => el.inputImportarArquivo.click());
    el.inputImportarArquivo.addEventListener("change", tratarArquivoImportado);
    el.btnConfiguracoes.addEventListener("click", abrirModalConfiguracoes);

    el.btnTema.addEventListener("click", async () => {
      estado.config.tema = estado.config.tema === "escuro" ? "claro" : "escuro";
      aplicarTema(estado.config.tema);
      await salvarDados();
    });

    el.btnFavoritoEditor.addEventListener("click", () => {
      estado.favoritoNoEditor = !estado.favoritoNoEditor;
      atualizarBotaoFavoritoEditor();
    });
    el.btnSalvar.addEventListener("click", salvarAtalhoAtual);
    el.btnDuplicar.addEventListener("click", duplicarAtalhoAtual);
    el.btnExcluir.addEventListener("click", confirmarExclusaoAtalho);
    el.campoComando.addEventListener("input", validarComandoEmTempoReal);

    el.listaVariaveis.querySelectorAll(".chip-var").forEach((btn) => {
      btn.addEventListener("click", () => inserirTagNoEditor(btn.getAttribute("data-tag") || ""));
    });

    el.areaTeste.addEventListener("input", () => {
      if (estado.expandindoTeste || estado.config.modoGatilho !== "imediato") return;
      const pos = el.areaTeste.selectionStart;
      const item = encontrarAtalhoTeste(el.areaTeste.value.slice(0, pos));
      if (item) expandirNaAreaTeste(item, "");
    });

    el.areaTeste.addEventListener("keydown", (ev) => {
      desbloquearAudio();
      if (estado.expandindoTeste || estado.config.modoGatilho !== "espaco") return;
      if (!GATILHOS_ESPACO.has(ev.key)) return;
      const pos = el.areaTeste.selectionStart;
      const item = encontrarAtalhoTeste(el.areaTeste.value.slice(0, pos));
      if (!item) return;
      ev.preventDefault();
      expandirNaAreaTeste(item, ev.key === "Enter" ? "\n" : (ev.key === "Tab" ? "\t" : " "));
    });

    el.quickAtiva.addEventListener("change", async () => {
      estado.config.extensaoAtiva = el.quickAtiva.checked;
      await salvarDados();
    });

    el.quickSom.addEventListener("change", async () => {
      estado.config.somAtivo = el.quickSom.checked;
      await salvarDados();
      if (estado.config.somAtivo) tocarSom();
    });

    el.cfgVolumeSom.addEventListener("input", () => {
      el.valorVolume.textContent = `${Math.round(Number(el.cfgVolumeSom.value) * 100)}%`;
    });

    el.btnTestarSom.addEventListener("click", () => {
      tocarSom({
        forcar: true,
        volume: Number(el.cfgVolumeSom.value),
        tipo: el.cfgTipoSom.value
      });
    });

    el.btnLimparTudo.addEventListener("click", () => {
      fecharModal("modalConfig");
      abrirModalConfirmacao(
        "Apagar todos os atalhos",
        "Isso vai remover TODOS os atalhos salvos agora. Deseja continuar?",
        async () => {
          estado.atalhos = [];
          await salvarDados();
          mostrarTelaInicio();
          renderizarTudo();
          mostrarToast("Todos os atalhos foram apagados.", "sucesso");
        }
      );
    });

    el.btnSalvarConfig.addEventListener("click", salvarConfiguracoesModal);
    el.btnConfirmarPasta.addEventListener("click", salvarPastaModal);

    el.btnCancelarConfirmacao.addEventListener("click", () => fecharModal("modalConfirmacao"));
    el.btnOkConfirmacao.addEventListener("click", async () => {
      const fn = estado.acaoConfirmacao;
      estado.acaoConfirmacao = null;
      fecharModal("modalConfirmacao");
      if (typeof fn === "function") await fn();
    });

    el.btnImportarMesclar.addEventListener("click", () => aplicarImportacao("mesclar"));
    el.btnImportarSubstituir.addEventListener("click", () => aplicarImportacao("substituir"));

    document.querySelectorAll("[data-fechar-modal]").forEach((btn) => {
      btn.addEventListener("click", () => fecharModal(btn.getAttribute("data-fechar-modal")));
    });

    if (temChromeStorage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((alteracoes, area) => {
        if (area !== "local") return;
        if (alteracoes.atalhos && Array.isArray(alteracoes.atalhos.newValue)) {
          estado.atalhos = alteracoes.atalhos.newValue;
          atualizarContador();
          renderizarArvore();
        }
        if (alteracoes.config && alteracoes.config.newValue) {
          estado.config = { ...CONFIG_PADRAO, ...alteracoes.config.newValue };
          atualizarControlesRapidos();
        }
      });
    }
  }

  async function iniciar() {
    ligarEventos();
    if (el.versaoApp) {
      try {
        const v = (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getManifest)
          ? chrome.runtime.getManifest().version
          : "2.1.2";
        el.versaoApp.textContent = `v${v}`;
      } catch (_e) {
        el.versaoApp.textContent = "v2.1.2";
      }
    }
    await carregarDados();
    renderizarTudo();
    aplicarParametrosUrl();
    notificarExtensao({ config: estado.config, pastas: estado.pastas, atalhos: estado.atalhos });
  }

  iniciar();
})();
