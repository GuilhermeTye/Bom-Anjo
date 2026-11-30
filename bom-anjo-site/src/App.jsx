import { useState, useEffect, useCallback, useRef } from "react";
import "./App.css";

import logoBomAnjo from "./assets/logo-bom-anjo.png";
import coslab from "./assets/coslab.jpeg";
import fcerro from "./assets/fcerro.jpeg";
import mottim from "./assets/mottim.jpeg";
import otica from "./assets/otica.jpeg";
import pedrinho from "./assets/pedrinho.jpeg";

import { supabase } from "./supabaseClient";
import Crediario from "./Crediario";
import CadastroClientes from "./CadastroClientes";

const whatsappNumber = "5541984127168";
const BUCKET_IMAGENS = "produtos-imagens";
const IMAGEM_PADRAO =
  "https://images.unsplash.com/photo-1526047932273-341f2a7631f9?auto=format&fit=crop&w=600&q=80";
const MAX_FALECIDOS = 4;

// Tabelas oficiais Code 128 (Set B: ASCII 32..126 + Start B + Stop)
const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

const CODE128_START_B = 104;
const CODE128_STOP = 106;

function gerarBarrasCode128(valorBruto) {
  const textoLimpo = String(valorBruto || "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim();

  if (!textoLimpo) return null;

  const codigos = [];
  let somaChecksum = CODE128_START_B;

  for (let i = 0; i < textoLimpo.length; i++) {
    const ascii = textoLimpo.charCodeAt(i);
    const code128Value = ascii - 32;
    if (code128Value < 0 || code128Value > 94) continue;
    codigos.push(code128Value);
    somaChecksum += (i + 1) * code128Value;
  }

  if (codigos.length === 0) return null;

  const digitoVerificador = somaChecksum % 103;
  const sequenciaIndices = [
    CODE128_START_B,
    ...codigos,
    digitoVerificador,
    CODE128_STOP,
  ];

  const barras = [];
  let x = 10;
  let ehBarraPreta = true;

  for (const idx of sequenciaIndices) {
    const padrao = CODE128_PATTERNS[idx];
    if (!padrao) continue;
    ehBarraPreta = true;
    for (let j = 0; j < padrao.length; j++) {
      const largura = Number(padrao[j]) * 2;
      if (ehBarraPreta) {
        barras.push({ x, width: largura });
      }
      x += largura;
      ehBarraPreta = !ehBarraPreta;
    }
  }

  return {
    texto: textoLimpo,
    barras,
    larguraTotal: x + 10,
  };
}

function CodigoBarrasSVG({ codigo }) {
  const dados = gerarBarrasCode128(codigo);
  if (!dados) {
    return (
      <div style={{ color: "#b91c1c", fontSize: "0.85rem", padding: "8px 0" }}>
        Código inválido para código de barras
      </div>
    );
  }

  return (
    <div
      style={{
        background: "#ffffff",
        color: "#000000",
        padding: "8px 10px 6px",
        borderRadius: "6px",
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "center",
        maxWidth: "100%",
      }}
    >
      <svg
        viewBox={`0 0 ${dados.larguraTotal} 64`}
        width="100%"
        height="64"
        style={{ maxWidth: "280px", display: "block" }}
        aria-label={`Código de barras ${dados.texto}`}
      >
        <rect x="0" y="0" width={dados.larguraTotal} height="64" fill="#ffffff" />
        {dados.barras.map((b, i) => (
          <rect key={i} x={b.x} y="4" width={b.width} height="56" fill="#000000" />
        ))}
      </svg>
      <span
        style={{
          fontFamily: "monospace",
          fontSize: "0.9rem",
          fontWeight: 700,
          letterSpacing: "0.14em",
          marginTop: "2px",
          color: "#000000",
        }}
      >
        {dados.texto}
      </span>
    </div>
  );
}

function criarFalecidoVazio() {
  return {
    nome: "",
    dataNascimento: "",
    dataFalecimento: "",
  };
}

function abrirWhatsApp(mensagem) {
  const texto = encodeURIComponent(mensagem);
  window.open(`https://wa.me/${whatsappNumber}?text=${texto}`, "_blank");
}

function verificarRotaLogin() {
  const caminho = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return caminho === "/login" || hash === "#login";
}

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatarDataBR(dataIso) {
  if (!dataIso) return "—";
  const partes = String(dataIso).split("-");
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  return dataIso;
}

function montarResumoFalecidos(lista) {
  if (!Array.isArray(lista) || lista.length === 0) return "";
  return lista
    .filter((f) => f.nome || f.dataNascimento || f.dataFalecimento)
    .map(
      (f, idx) =>
        `${idx + 1}. ${f.nome || "Não informado"} | Nasc.: ${formatarDataBR(
          f.dataNascimento,
        )} | Falec.: ${formatarDataBR(f.dataFalecimento)}`,
    )
    .join(" ; ");
}

function obterCodigoReferenciaProduto(prod) {
  const cod = (prod?.codigo_barras || "").trim();
  if (cod) return cod;
  return String(prod?.id || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 12);
}

async function fazerUploadImagem(arquivo) {
  const extensao = arquivo.name.split(".").pop()?.toLowerCase() || "jpg";
  const nomeUnico = `${Date.now()}-${Math.random()
    .toString(36)
    .substring(2, 8)}.${extensao}`;
  const caminhoArquivo = `itens/${nomeUnico}`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_IMAGENS)
    .upload(caminhoArquivo, arquivo, {
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    throw new Error("Falha ao enviar imagem: " + uploadError.message);
  }

  const { data } = supabase.storage
    .from(BUCKET_IMAGENS)
    .getPublicUrl(caminhoArquivo);

  return data.publicUrl;
}

export default function App() {
  const [produtos, setProdutos] = useState([]);
  const [vendas, setVendas] = useState([]);

  const [usuario, setUsuario] = useState(null);
  const [rotaAdminAtiva, setRotaAdminAtiva] = useState(verificarRotaLogin);
  const [emailLogin, setEmailLogin] = useState("");
  const [senhaLogin, setSenhaLogin] = useState("");
  const [erroLogin, setErroLogin] = useState("");
  const [abaAdmin, setAbaAdmin] = useState("produtos"); // 'produtos' | 'vendas' | 'crediario' | 'clientes'

  const [buscaAdmin, setBuscaAdmin] = useState("");
  const [filtroCategoriaAdmin, setFiltroCategoriaAdmin] = useState("todos");
  const [modalNovoProdutoAberto, setModalNovoProdutoAberto] = useState(false);
  const [produtoEditando, setProdutoEditando] = useState(null);
  const [etiquetaProduto, setEtiquetaProduto] = useState(null);
  const [excluindoVendaId, setExcluindoVendaId] = useState(null);
  const [imagemAmpliada, setImagemAmpliada] = useState(null);

  const [modalNovaVendaAberto, setModalNovaVendaAberto] = useState(false);
  const [salvandoVendaManual, setSalvandoVendaManual] = useState(false);
  const [buscaProdutoVendaManual, setBuscaProdutoVendaManual] = useState("");
  const [listaProdutosVendaAberta, setListaProdutosVendaAberta] =
    useState(false);
  const [avisoLeitorVendaManual, setAvisoLeitorVendaManual] = useState("");
  const inputBuscaVendaRef = useRef(null);
  const inputBuscaProdutosRef = useRef(null);

  const [novaVenda, setNovaVenda] = useState({
    produtoId: "",
    valor: "",
    clienteNome: "",
    clienteTelefone: "",
    clienteCpf: "",
    clienteEndereco: "",
    homenagem: "",
    status: "Pendente",
    falecidos: [criarFalecidoVazio()],
  });

  const [arquivoNovoProduto, setArquivoNovoProduto] = useState(null);
  const [previewNovoProduto, setPreviewNovoProduto] = useState("");
  const [arquivoEdicao, setArquivoEdicao] = useState(null);
  const [previewEdicao, setPreviewEdicao] = useState("");
  const [salvandoProduto, setSalvandoProduto] = useState(false);

  const [novoProduto, setNovoProduto] = useState({
    nome: "",
    categoria: "coroa",
    codigoBarras: "",
    precoCusto: "",
    preco: "",
    estoque: "",
    descricao: "",
    imagemUrl: "",
  });

  const [produtoSelecionado, setProdutoSelecionado] = useState(null);
  const [dadosCliente, setDadosCliente] = useState({
    nome: "",
    telefone: "",
    cpf: "",
    endereco: "",
    homenagem: "",
  });
  const [falecidos, setFalecidos] = useState([criarFalecidoVazio()]);
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const [pedidoConcluido, setPedidoConcluido] = useState(null);

  const carregarProdutos = useCallback(async () => {
    const { data, error } = await supabase
      .from("produtos")
      .select("*")
      .order("nome", { ascending: true });

    if (!error && data) {
      setProdutos(data);
    }
  }, []);

  const carregarVendas = useCallback(async () => {
    const { data, error } = await supabase
      .from("vendas")
      .select("*")
      .order("criado_em", { ascending: false });

    if (!error && data) {
      setVendas(data);
    }
  }, []);

  useEffect(() => {
    const aoMudarUrl = () => {
      setRotaAdminAtiva(verificarRotaLogin());
    };
    window.addEventListener("popstate", aoMudarUrl);
    window.addEventListener("hashchange", aoMudarUrl);
    return () => {
      window.removeEventListener("popstate", aoMudarUrl);
      window.removeEventListener("hashchange", aoMudarUrl);
    };
  }, []);

  useEffect(() => {
    if (!imagemAmpliada) return;
    const aoPressionarTecla = (e) => {
      if (e.key === "Escape") setImagemAmpliada(null);
    };
    window.addEventListener("keydown", aoPressionarTecla);
    return () => window.removeEventListener("keydown", aoPressionarTecla);
  }, [imagemAmpliada]);

  useEffect(() => {
    carregarProdutos();

    supabase.auth.getSession().then(({ data }) => {
      setUsuario(data.session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      setUsuario(user);
      if (user) {
        carregarVendas();
      } else {
        setVendas([]);
      }
    });

    const channel = supabase
      .channel("public-produtos-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "produtos" },
        () => {
          carregarProdutos();
        },
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
      supabase.removeChannel(channel);
    };
  }, [carregarProdutos, carregarVendas]);

  useEffect(() => {
    if (usuario && rotaAdminAtiva) {
      carregarVendas();
    }
  }, [usuario, rotaAdminAtiva, carregarVendas]);

  useEffect(() => {
    if (modalNovaVendaAberto) {
      setTimeout(() => {
        inputBuscaVendaRef.current?.focus();
      }, 60);
    }
  }, [modalNovaVendaAberto]);

  function abrirCheckoutProduto(item) {
    setPedidoConcluido(null);
    setFalecidos([criarFalecidoVazio()]);
    setProdutoSelecionado(item);
  }

  function adicionarFalecido() {
    setFalecidos((atual) =>
      atual.length >= MAX_FALECIDOS ? atual : [...atual, criarFalecidoVazio()],
    );
  }

  function removerFalecido(index) {
    setFalecidos((atual) =>
      atual.length <= 1 ? atual : atual.filter((_, i) => i !== index),
    );
  }

  function atualizarFalecido(index, campo, valor) {
    setFalecidos((atual) =>
      atual.map((item, i) => (i === index ? { ...item, [campo]: valor } : item)),
    );
  }

  function buscarProdutoPorCodigoExato(codigoDigitado) {
    const termo = String(codigoDigitado || "").trim().toLowerCase();
    if (!termo) return null;
    return (
      produtos.find((p) => {
        const codBarras = (p.codigo_barras || "").trim().toLowerCase();
        const refEtiqueta = obterCodigoReferenciaProduto(p).toLowerCase();
        return codBarras === termo || refEtiqueta === termo;
      }) || null
    );
  }

  function abrirModalNovaVenda(produtoInicial = null) {
    setAvisoLeitorVendaManual("");
    if (produtoInicial) {
      setBuscaProdutoVendaManual(produtoInicial.nome);
      setListaProdutosVendaAberta(false);
      setNovaVenda({
        produtoId: String(produtoInicial.id),
        valor: String(produtoInicial.preco ?? ""),
        clienteNome: "",
        clienteTelefone: "",
        clienteCpf: "",
        clienteEndereco: "",
        homenagem: "",
        status: "Pendente",
        falecidos: [criarFalecidoVazio()],
      });
    } else {
      setBuscaProdutoVendaManual("");
      setListaProdutosVendaAberta(false);
      setNovaVenda({
        produtoId: "",
        valor: "",
        clienteNome: "",
        clienteTelefone: "",
        clienteCpf: "",
        clienteEndereco: "",
        homenagem: "",
        status: "Pendente",
        falecidos: [criarFalecidoVazio()],
      });
    }
    setModalNovaVendaAberto(true);
  }

  function selecionarProdutoNaVendaManual(prod) {
    if (!prod) return;
    if (Number(prod.estoque || 0) <= 0) {
      setAvisoLeitorVendaManual(
        `O produto "${prod.nome}" está sem estoque disponível.`,
      );
      return;
    }
    setAvisoLeitorVendaManual("");
    setBuscaProdutoVendaManual(prod.nome);
    setListaProdutosVendaAberta(false);
    setNovaVenda((atual) => ({
      ...atual,
      produtoId: String(prod.id),
      valor: String(prod.preco ?? ""),
    }));
  }

  function handleDigitarOuBiparProdutoVenda(valorDigitado) {
    setBuscaProdutoVendaManual(valorDigitado);
    setListaProdutosVendaAberta(true);
    setAvisoLeitorVendaManual("");

    const texto = valorDigitado.trim();
    if (!texto) {
      setNovaVenda((atual) => ({ ...atual, produtoId: "", valor: "" }));
      return;
    }

    // Se o leitor de código de barras preencher um código exato, já seleciona automaticamente
    const encontradoExato = buscarProdutoPorCodigoExato(texto);
    if (encontradoExato) {
      selecionarProdutoNaVendaManual(encontradoExato);
      return;
    }

    setNovaVenda((atual) => ({ ...atual, produtoId: "" }));
  }

  function handleKeyDownBuscaVendaManual(e) {
    if (e.key !== "Enter") return;
    e.preventDefault();

    const texto = buscaProdutoVendaManual.trim();
    if (!texto) return;

    const exato = buscarProdutoPorCodigoExato(texto);
    if (exato) {
      selecionarProdutoNaVendaManual(exato);
      return;
    }

    const correspondencias = produtos.filter((p) => {
      const t = texto.toLowerCase();
      return (
        p.nome.toLowerCase().includes(t) ||
        (p.codigo_barras || "").toLowerCase().includes(t) ||
        obterCodigoReferenciaProduto(p).toLowerCase().includes(t)
      );
    });

    if (correspondencias.length === 1) {
      selecionarProdutoNaVendaManual(correspondencias[0]);
    } else if (correspondencias.length === 0) {
      setAvisoLeitorVendaManual(
        `Nenhum produto encontrado para "${texto}".`,
      );
    }
  }

  function adicionarFalecidoManual() {
    setNovaVenda((atual) =>
      atual.falecidos.length >= MAX_FALECIDOS
        ? atual
        : { ...atual, falecidos: [...atual.falecidos, criarFalecidoVazio()] },
    );
  }

  function removerFalecidoManual(index) {
    setNovaVenda((atual) =>
      atual.falecidos.length <= 1
        ? atual
        : {
            ...atual,
            falecidos: atual.falecidos.filter((_, i) => i !== index),
          },
    );
  }

  function atualizarFalecidoManual(index, campo, valor) {
    setNovaVenda((atual) => ({
      ...atual,
      falecidos: atual.falecidos.map((item, i) =>
        i === index ? { ...item, [campo]: valor } : item,
      ),
    }));
  }

  async function handleCriarVendaManual(e) {
    e.preventDefault();
    const prod = produtos.find(
      (p) => String(p.id) === String(novaVenda.produtoId),
    );
    if (!prod) {
      alert("Digite o nome ou escaneie o código de barras de um produto válido.");
      inputBuscaVendaRef.current?.focus();
      return;
    }
    if (Number(prod.estoque || 0) <= 0) {
      alert("Este produto está sem estoque.");
      return;
    }

    const falecidosLimpos = novaVenda.falecidos
      .slice(0, MAX_FALECIDOS)
      .map((f) => ({
        nome: f.nome.trim(),
        dataNascimento: f.dataNascimento,
        dataFalecimento: f.dataFalecimento,
      }));

    const resumoFalecidos = montarResumoFalecidos(falecidosLimpos);
    const homenagemComFalecidos = resumoFalecidos
      ? `${novaVenda.homenagem.trim()} [Falecidos: ${resumoFalecidos}]`.trim()
      : novaVenda.homenagem.trim();

    setSalvandoVendaManual(true);
    try {
      const { data, error } = await supabase.rpc(
        "registrar_venda_e_baixar_estoque",
        {
          p_produto_id: prod.id,
          p_cliente_nome: novaVenda.clienteNome.trim(),
          p_cliente_telefone: novaVenda.clienteTelefone.trim(),
          p_cliente_cpf: novaVenda.clienteCpf.trim(),
          p_cliente_endereco: novaVenda.clienteEndereco.trim(),
          p_mensagem_homenagem: homenagemComFalecidos,
        },
      );

      if (error) throw error;

      const valorInformado = parseFloat(
        String(novaVenda.valor || "").replace(",", "."),
      );
      const vendaId = data?.id || data?.venda_id;

      if (vendaId) {
        const atualizacaoExtra = {};
        if (
          !Number.isNaN(valorInformado) &&
          valorInformado !== Number(prod.preco)
        ) {
          atualizacaoExtra.valor = valorInformado;
        }
        if (novaVenda.status === "Entregue") {
          atualizacaoExtra.status = "Entregue";
        }
        if (Object.keys(atualizacaoExtra).length > 0) {
          await supabase
            .from("vendas")
            .update(atualizacaoExtra)
            .eq("id", vendaId);
        }
      }

      setModalNovaVendaAberto(false);
      await Promise.all([carregarVendas(), carregarProdutos()]);
    } catch (error) {
      alert(error.message || "Erro ao registrar venda manual.");
    } finally {
      setSalvandoVendaManual(false);
    }
  }

  function fecharRotaAdmin() {
    setRotaAdminAtiva(false);
    setModalNovoProdutoAberto(false);
    setModalNovaVendaAberto(false);
    setProdutoEditando(null);
    setEtiquetaProduto(null);
    window.history.pushState({}, "", "/");
  }

  function abrirModalNovoProduto() {
    setArquivoNovoProduto(null);
    setPreviewNovoProduto("");
    setModalNovoProdutoAberto(true);
  }

  function handleSelecionarArquivoNovo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setArquivoNovoProduto(file);
    setPreviewNovoProduto(URL.createObjectURL(file));
  }

  function abrirModalEditarProduto(prod) {
    setArquivoEdicao(null);
    setPreviewEdicao(prod.imagem_url || "");
    setProdutoEditando({ ...prod });
  }

  function handleSelecionarArquivoEdicao(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setArquivoEdicao(file);
    setPreviewEdicao(URL.createObjectURL(file));
  }

  async function handleLogin(e) {
    e.preventDefault();
    setErroLogin("");
    const { error } = await supabase.auth.signInWithPassword({
      email: emailLogin,
      password: senhaLogin,
    });

    if (error) {
      setErroLogin("E-mail ou senha inválidos.");
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    fecharRotaAdmin();
  }

  async function handleCadastrarProduto(e) {
    e.preventDefault();
    if (!novoProduto.nome || !novoProduto.preco || !novoProduto.estoque) return;

    setSalvandoProduto(true);
    try {
      let urlFinal = novoProduto.imagemUrl.trim() || IMAGEM_PADRAO;

      if (arquivoNovoProduto) {
        urlFinal = await fazerUploadImagem(arquivoNovoProduto);
      }

      const custoNumerico = parseFloat(
        String(novoProduto.precoCusto || "0").replace(",", "."),
      );
      const vendaNumerica = parseFloat(
        String(novoProduto.preco).replace(",", "."),
      );
      const estoqueNumerico = parseInt(novoProduto.estoque, 10);

      const { error } = await supabase.from("produtos").insert([
        {
          nome: novoProduto.nome.trim(),
          categoria: novoProduto.categoria,
          codigo_barras: novoProduto.codigoBarras.trim(),
          preco_custo: custoNumerico,
          preco: vendaNumerica,
          estoque: estoqueNumerico,
          descricao: novoProduto.descricao.trim(),
          imagem_url: urlFinal,
        },
      ]);

      if (error) throw error;

      setNovoProduto({
        nome: "",
        categoria: "coroa",
        codigoBarras: "",
        precoCusto: "",
        preco: "",
        estoque: "",
        descricao: "",
        imagemUrl: "",
      });
      setArquivoNovoProduto(null);
      setPreviewNovoProduto("");
      setModalNovoProdutoAberto(false);
      await carregarProdutos();
    } catch (error) {
      alert(error.message || "Erro ao cadastrar produto.");
    } finally {
      setSalvandoProduto(false);
    }
  }

  async function handleSalvarEdicaoProduto(e) {
    e.preventDefault();
    if (!produtoEditando) return;

    setSalvandoProduto(true);
    try {
      let urlFinal = (produtoEditando.imagem_url || "").trim() || IMAGEM_PADRAO;

      if (arquivoEdicao) {
        urlFinal = await fazerUploadImagem(arquivoEdicao);
      }

      const { error } = await supabase
        .from("produtos")
        .update({
          nome: produtoEditando.nome.trim(),
          categoria: produtoEditando.categoria,
          codigo_barras: (produtoEditando.codigo_barras || "").trim(),
          preco_custo: parseFloat(
            String(produtoEditando.preco_custo || 0).replace(",", "."),
          ),
          preco: parseFloat(
            String(produtoEditando.preco || 0).replace(",", "."),
          ),
          estoque: Math.max(0, parseInt(produtoEditando.estoque, 10) || 0),
          descricao: (produtoEditando.descricao || "").trim(),
          imagem_url: urlFinal,
        })
        .eq("id", produtoEditando.id);

      if (error) throw error;

      setProdutoEditando(null);
      setArquivoEdicao(null);
      setPreviewEdicao("");
      await carregarProdutos();
    } catch (error) {
      alert(error.message || "Erro ao atualizar produto.");
    } finally {
      setSalvandoProduto(false);
    }
  }

  async function excluirProduto(id) {
    if (!window.confirm("Deseja realmente remover este produto?")) return;
    const { error } = await supabase.from("produtos").delete().eq("id", id);
    if (error) {
      alert(
        "Não foi possível excluir (verifique se há vendas vinculadas a este item).",
      );
    } else {
      await carregarProdutos();
    }
  }

  async function handleFinalizarCompra(e) {
    e.preventDefault();
    if (!produtoSelecionado || produtoSelecionado.estoque <= 0) return;

    const falecidosLimpos = falecidos.slice(0, MAX_FALECIDOS).map((f) => ({
      nome: f.nome.trim(),
      dataNascimento: f.dataNascimento,
      dataFalecimento: f.dataFalecimento,
    }));

    const resumoFalecidos = montarResumoFalecidos(falecidosLimpos);
    const homenagemComFalecidos = resumoFalecidos
      ? `${dadosCliente.homenagem.trim()} [Falecidos: ${resumoFalecidos}]`.trim()
      : dadosCliente.homenagem.trim();

    setEnviandoPedido(true);
    try {
      const { data, error } = await supabase.rpc(
        "registrar_venda_e_baixar_estoque",
        {
          p_produto_id: produtoSelecionado.id,
          p_cliente_nome: dadosCliente.nome,
          p_cliente_telefone: dadosCliente.telefone,
          p_cliente_cpf: dadosCliente.cpf,
          p_cliente_endereco: dadosCliente.endereco,
          p_mensagem_homenagem: homenagemComFalecidos,
        },
      );

      if (error) throw error;

      setPedidoConcluido({
        ...(data || {}),
        produto_nome: data?.produto_nome || produtoSelecionado.nome,
        cliente_nome: data?.cliente_nome || dadosCliente.nome,
        cliente_cpf: data?.cliente_cpf || dadosCliente.cpf,
        cliente_telefone: data?.cliente_telefone || dadosCliente.telefone,
        cliente_endereco: data?.cliente_endereco || dadosCliente.endereco,
        mensagem_homenagem:
          data?.mensagem_homenagem || dadosCliente.homenagem,
        falecidos: falecidosLimpos,
      });

      setDadosCliente({
        nome: "",
        telefone: "",
        cpf: "",
        endereco: "",
        homenagem: "",
      });
      setFalecidos([criarFalecidoVazio()]);
      await carregarProdutos();
      if (usuario) await carregarVendas();
    } catch (error) {
      alert(error.message || "Ocorreu um erro ao registrar seu pedido.");
    } finally {
      setEnviandoPedido(false);
    }
  }

  async function alternarStatusVenda(venda) {
    const proximoStatus = venda.status === "Pendente" ? "Entregue" : "Pendente";
    const { error } = await supabase
      .from("vendas")
      .update({ status: proximoStatus })
      .eq("id", venda.id);

    if (!error) {
      await carregarVendas();
    }
  }

  async function excluirVenda(venda) {
    const confirmar = window.confirm(
      `Deseja excluir a venda de "${venda.produto_nome}" (${venda.cliente_nome}) e devolver o item ao estoque?`,
    );
    if (!confirmar) return;

    setExcluindoVendaId(venda.id);
    try {
      const { error } = await supabase.rpc("excluir_venda_e_devolver_estoque", {
        p_venda_id: venda.id,
      });

      if (error) throw error;

      await Promise.all([carregarVendas(), carregarProdutos()]);
    } catch (error) {
      alert(error.message || "Erro ao excluir venda e devolver estoque.");
    } finally {
      setExcluindoVendaId(null);
    }
  }

  const totalProdutos = produtos.length;
  const valorEmEstoque = produtos.reduce(
    (acc, p) => acc + Number(p.preco_custo || 0) * Number(p.estoque || 0),
    0,
  );
  const produtosSemEstoque = produtos.filter(
    (p) => Number(p.estoque || 0) <= 0,
  ).length;
  const lucroPotencial = produtos.reduce((acc, p) => {
    const lucroUnit = Number(p.preco || 0) - Number(p.preco_custo || 0);
    return acc + lucroUnit * Number(p.estoque || 0);
  }, 0);

  const produtosFiltrados = produtos.filter((p) => {
    const termo = buscaAdmin.trim().toLowerCase();
    const bateBusca =
      !termo ||
      p.nome.toLowerCase().includes(termo) ||
      (p.descricao || "").toLowerCase().includes(termo) ||
      (p.codigo_barras || "").toLowerCase().includes(termo) ||
      obterCodigoReferenciaProduto(p).toLowerCase().includes(termo);
    const bateCategoria =
      filtroCategoriaAdmin === "todos" || p.categoria === filtroCategoriaAdmin;
    return bateBusca && bateCategoria;
  });

  const produtoEscaneadoExato = buscarProdutoPorCodigoExato(buscaAdmin);

  const produtosSugeridosVendaManual = produtos.filter((p) => {
    const termo = buscaProdutoVendaManual.trim().toLowerCase();
    if (!termo) return true;
    return (
      p.nome.toLowerCase().includes(termo) ||
      (p.codigo_barras || "").toLowerCase().includes(termo) ||
      obterCodigoReferenciaProduto(p).toLowerCase().includes(termo)
    );
  });

  const produtoSelecionadoVendaManual = produtos.find(
    (p) => String(p.id) === String(novaVenda.produtoId),
  );

  const coroas = produtos.filter((p) => p.categoria === "coroa");
  const placas = produtos.filter((p) => p.categoria === "placa");

  const planos = [
    {
      nome: "Plano A+",
      destaque: true,
      selo: "Diamante",
      preco: "R$ 110,00",
      dia: "R$ 3,66 por dia",
      descricao:
        "Plano mais completo, com cobertura familiar e assistência premium.",
      beneficios: [
        "Titular, cônjuge, filhos, pai e mãe, sogro e sogra",
        "Urna sextavada com visor, verniz brilho e alça-varão",
        "Bíblia ou crucifixo na tampa",
        "Assepsia e tanatopraxia padrão",
        "Flores especiais, véu orvalhado renda especial luxo",
        "Coroa de flores naturais se disponível",
        "Faixa de homenagem personalizada",
        "Velório com paramentação conforme religião",
        "Livro de presença e kit café",
        "Translado e liberação em Cerro Azul, Doutor Ulysses, Curitiba e região metropolitana",
        "Velório e sepultamento em Cerro Azul e Doutor Ulysses",
        "Terno masculino completo ou tailleur feminino completo",
      ],
    },
    {
      nome: "Plano A",
      selo: "Ouro",
      preco: "R$ 65,00",
      dia: "R$ 2,16 por dia",
      descricao:
        "Plano familiar com excelente equilíbrio entre cobertura e valor.",
      beneficios: [
        "Titular, cônjuge, filhos, pai e mãe, sogro e sogra",
        "Urna sextavada com visor, verniz brilho e alça-varão",
        "Bíblia ou crucifixo na tampa",
        "Inclui assepsia",
        "Flores especiais",
        "Véu orvalhado renda especial luxo",
        "Coroa de flores especiais",
        "Faixa de homenagem personalizada",
        "Velório com paramentação conforme religião",
        "Livro de presença e kit café",
        "Translado e liberação em Cerro Azul, Doutor Ulysses, Curitiba e região metropolitana",
      ],
    },
    {
      nome: "Plano B",
      selo: "Prata",
      preco: "R$ 55,00",
      dia: "R$ 1,83 por dia",
      descricao: "Plano acessível para proteger sua família com segurança.",
      beneficios: [
        "Titular, cônjuge, filhos, pai e mãe, sogro e sogra",
        "Urna sextavada com visor, verniz brilho e alça-varão",
        "Inclui assepsia",
        "Flores permanentes",
        "Véu orvalhado renda larga",
        "Coroa de flores permanentes",
        "Faixa de homenagem personalizada",
        "Velório com paramentação conforme religião",
        "Livro de presença e kit café",
        "Translado e liberação em Cerro Azul, Doutor Ulysses, Curitiba e região metropolitana",
      ],
    },
    {
      nome: "Plano C",
      selo: "Bronze",
      preco: "R$ 45,00",
      dia: "R$ 1,50 por dia",
      descricao:
        "Plano de entrada para quem busca proteção familiar essencial.",
      beneficios: [
        "Titular, cônjuge, filhos, pai e mãe, sogro e sogra",
        "Urna sextavada com visor, verniz brilho e alça-parreira",
        "Inclui assepsia",
        "Flores permanentes",
        "Véu orvalhado renda larga",
        "Coroa de flores permanentes",
        "Faixa de homenagem personalizada",
        "Velório com paramentação conforme religião",
        "Livro de presença e kit café",
        "Translado e liberação em Cerro Azul, Doutor Ulysses, Curitiba e região metropolitana",
      ],
    },
  ];

  const parceiros = [
    { nome: "Dr. Pedro Almeida", imagem: pedrinho, categoria: "Dentista" },
    { nome: "Coslab", imagem: coslab, categoria: "Laboratório" },
    { nome: "Farmácia Cerro Azul", imagem: fcerro, categoria: "Farmácia" },
    { nome: "Mottim Gás", imagem: mottim, categoria: "Gás" },
    { nome: "Centro Ótico Tropical", imagem: otica, categoria: "Ótica" },
  ];

  // =========================================================
  // AMBIENTE ADMINISTRATIVO (/login)
  // =========================================================
  if (rotaAdminAtiva && usuario) {
    const codigoEtiqueta = etiquetaProduto
      ? obterCodigoReferenciaProduto(etiquetaProduto)
      : "";

    return (
      <div className="smartUpShell">
        <header className="smartUpTopbar no-print">
          <div className="smartUpBrand">
            <img src={logoBomAnjo} alt="Bom Anjo" />
            <div>
              <strong>Bom Anjo</strong>
              <span>Gestão de Coroas, Placas e Crediário</span>
            </div>
          </div>

          <nav className="smartUpNav">
            <button
              type="button"
              className={
                abaAdmin === "produtos"
                  ? "smartUpNavItem active"
                  : "smartUpNavItem"
              }
              onClick={() => setAbaAdmin("produtos")}
            >
              Produtos
            </button>
            <button
              type="button"
              className={
                abaAdmin === "vendas" ? "smartUpNavItem active" : "smartUpNavItem"
              }
              onClick={() => setAbaAdmin("vendas")}
            >
              Vendas ({vendas.length})
            </button>
            <button
              type="button"
              className={
                abaAdmin === "crediario"
                  ? "smartUpNavItem active"
                  : "smartUpNavItem"
              }
              onClick={() => setAbaAdmin("crediario")}
            >
              Crediário
            </button>
            <button
              type="button"
              className={
                abaAdmin === "clientes"
                  ? "smartUpNavItem active"
                  : "smartUpNavItem"
              }
              onClick={() => setAbaAdmin("clientes")}
            >
              Clientes
            </button>
            <button
              type="button"
              className="smartUpNavItem"
              onClick={fecharRotaAdmin}
            >
              Ver Site
            </button>
            <button
              type="button"
              className="smartUpLogoutBtn"
              onClick={handleLogout}
            >
              Sair
            </button>
          </nav>
        </header>

        <main className="smartUpMain">
          {abaAdmin === "clientes" ? (
            <CadastroClientes />
          ) : abaAdmin === "crediario" ? (
            <Crediario />
          ) : abaAdmin === "produtos" ? (
            <>
              <div className="smartUpPageHead no-print">
                <div>
                  <h1>Produtos</h1>
                  <p>
                    Digite o nome ou escaneie o código de barras para localizar
                    rapidamente
                  </p>
                </div>
                <button
                  type="button"
                  className="smartUpPrimaryBtn"
                  onClick={abrirModalNovoProduto}
                >
                  Novo produto
                </button>
              </div>

              <div className="smartUpFilterCard no-print">
                <input
                  ref={inputBuscaProdutosRef}
                  type="text"
                  placeholder="Digite o nome ou escaneie o código de barras..."
                  value={buscaAdmin}
                  onChange={(e) => setBuscaAdmin(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                    }
                  }}
                />
                {buscaAdmin && (
                  <button
                    type="button"
                    className="smartUpCancelBtn"
                    onClick={() => {
                      setBuscaAdmin("");
                      inputBuscaProdutosRef.current?.focus();
                    }}
                  >
                    Limpar
                  </button>
                )}
                <select
                  value={filtroCategoriaAdmin}
                  onChange={(e) => setFiltroCategoriaAdmin(e.target.value)}
                >
                  <option value="todos">Todos os produtos</option>
                  <option value="coroa">Coroas de Flores</option>
                  <option value="placa">Placas de Homenagem</option>
                </select>
              </div>

              {produtoEscaneadoExato && (
                <div
                  className="smartUpFilterCard no-print"
                  style={{
                    justifyContent: "space-between",
                    alignItems: "center",
                    borderColor: "#0f766e",
                  }}
                >
                  <div>
                    <strong>
                      Código bipado: {produtoEscaneadoExato.nome}
                    </strong>{" "}
                    — R$ {formatarMoeda(produtoEscaneadoExato.preco)} (
                    {produtoEscaneadoExato.estoque} em estoque)
                  </div>
                  <div className="actionBtnsGroup">
                    {Number(produtoEscaneadoExato.estoque || 0) > 0 && (
                      <button
                        type="button"
                        className="smartUpPrimaryBtn"
                        onClick={() => {
                          setAbaAdmin("vendas");
                          abrirModalNovaVenda(produtoEscaneadoExato);
                        }}
                      >
                        Vender este item
                      </button>
                    )}
                    <button
                      type="button"
                      className="btnAtualizar"
                      onClick={() =>
                        abrirModalEditarProduto(produtoEscaneadoExato)
                      }
                    >
                      Atualizar
                    </button>
                  </div>
                </div>
              )}

              <div className="smartUpKpiGrid no-print">
                <div className="smartUpKpiCard">
                  <span>Produtos</span>
                  <strong>{totalProdutos}</strong>
                </div>
                <div className="smartUpKpiCard">
                  <span>Valor em Estoque</span>
                  <strong className="teal">
                    R$ {formatarMoeda(valorEmEstoque)}
                  </strong>
                </div>
                <div className="smartUpKpiCard">
                  <span>Produtos sem estoque</span>
                  <strong className="red">{produtosSemEstoque}</strong>
                </div>
                <div className="smartUpKpiCard">
                  <span>Lucro Potencial</span>
                  <strong className="green">
                    R$ {formatarMoeda(lucroPotencial)}
                  </strong>
                </div>
              </div>

              <div className="smartUpTableCard no-print">
                <div className="smartUpTableTitle">Lista de produtos</div>
                <div className="smartUpTableWrap">
                  <table className="smartUpTable">
                    <thead>
                      <tr>
                        <th>Nome</th>
                        <th>Código de barras</th>
                        <th>Custo</th>
                        <th>Venda</th>
                        <th>Lucro</th>
                        <th>Estoque</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {produtosFiltrados.length === 0 ? (
                        <tr>
                          <td colSpan="7" className="emptyRow">
                            Nenhum produto encontrado. Clique em "Novo produto"
                            para cadastrar.
                          </td>
                        </tr>
                      ) : (
                        produtosFiltrados.map((prod) => {
                          const lucroUnit =
                            Number(prod.preco || 0) -
                            Number(prod.preco_custo || 0);
                          return (
                            <tr key={prod.id}>
                              <td>
                                <div className="prodCellWithThumb">
                                  {prod.imagem_url && (
                                    <img
                                      src={prod.imagem_url}
                                      alt={prod.nome}
                                      className="tableThumbImg"
                                    />
                                  )}
                                  <div>
                                    <strong>{prod.nome}</strong>
                                    <span className="catPill">
                                      {prod.categoria === "coroa"
                                        ? "Coroa"
                                        : "Placa"}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="barcodeCell">
                                {prod.codigo_barras || "—"}
                              </td>
                              <td>R$ {formatarMoeda(prod.preco_custo)}</td>
                              <td>R$ {formatarMoeda(prod.preco)}</td>
                              <td
                                className={
                                  lucroUnit >= 0
                                    ? "profitPositive"
                                    : "profitNegative"
                                }
                              >
                                R$ {formatarMoeda(lucroUnit)}
                              </td>
                              <td>{prod.estoque}</td>
                              <td>
                                <div className="actionBtnsGroup">
                                  <button
                                    type="button"
                                    className="btnAtualizar"
                                    onClick={() => abrirModalEditarProduto(prod)}
                                  >
                                    Atualizar
                                  </button>
                                  <button
                                    type="button"
                                    className="btnEtiqueta"
                                    onClick={() => setEtiquetaProduto(prod)}
                                  >
                                    🏷 Etiqueta
                                  </button>
                                  <button
                                    type="button"
                                    className="btnExcluir"
                                    onClick={() => excluirProduto(prod.id)}
                                  >
                                    Excluir
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="smartUpPageHead">
                <div>
                  <h1>Vendas</h1>
                  <p>
                    Vendas registradas pelo site ou lançadas manualmente no
                    sistema
                  </p>
                </div>
                <button
                  type="button"
                  className="smartUpPrimaryBtn"
                  onClick={() => abrirModalNovaVenda()}
                >
                  Nova venda
                </button>
              </div>

              <div className="smartUpTableCard">
                <div className="smartUpTableTitle">Vendas registradas</div>
                <div className="smartUpTableWrap">
                  <table className="smartUpTable">
                    <thead>
                      <tr>
                        <th>Produto</th>
                        <th>Valor</th>
                        <th>Cliente</th>
                        <th>Telefone</th>
                        <th>CPF</th>
                        <th>Endereço / Homenagem</th>
                        <th>Status</th>
                        <th>Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vendas.length === 0 ? (
                        <tr>
                          <td colSpan="8" className="emptyRow">
                            Nenhuma venda registrada até o momento.
                          </td>
                        </tr>
                      ) : (
                        vendas.map((v) => (
                          <tr key={v.id}>
                            <td>
                              <strong>{v.produto_nome}</strong>
                            </td>
                            <td>R$ {formatarMoeda(v.valor)}</td>
                            <td>{v.cliente_nome}</td>
                            <td>{v.cliente_telefone}</td>
                            <td>{v.cliente_cpf}</td>
                            <td>
                              <div>{v.cliente_endereco}</div>
                              {v.mensagem_homenagem && (
                                <small className="homenagemText">
                                  {v.mensagem_homenagem}
                                </small>
                              )}
                            </td>
                            <td>
                              <span
                                className={
                                  v.status === "Entregue"
                                    ? "statusPill done"
                                    : "statusPill pending"
                                }
                              >
                                {v.status}
                              </span>
                            </td>
                            <td>
                              <div className="actionBtnsGroup">
                                <button
                                  type="button"
                                  className="btnAtualizar"
                                  onClick={() => alternarStatusVenda(v)}
                                >
                                  {v.status === "Pendente"
                                    ? "Marcar Entregue"
                                    : "Reabrir"}
                                </button>
                                <button
                                  type="button"
                                  className="btnExcluir"
                                  disabled={excluindoVendaId === v.id}
                                  onClick={() => excluirVenda(v)}
                                >
                                  {excluindoVendaId === v.id
                                    ? "Excluindo..."
                                    : "Excluir"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </main>

        {/* MODAL NOVA VENDA MANUAL */}
        {modalNovaVendaAberto && (
          <div className="smartUpModalOverlay no-print">
            <div className="smartUpModalBox">
              <div className="smartUpModalHead">
                <h2>Nova venda</h2>
                <button
                  type="button"
                  className="smartUpCloseBtn"
                  onClick={() => setModalNovaVendaAberto(false)}
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleCriarVendaManual} className="smartUpForm">
                <div className="smartUpFormGrid">
                  <div style={{ position: "relative" }}>
                    <label>
                      Produto (digite o nome ou escaneie o código) *
                      <input
                        ref={inputBuscaVendaRef}
                        type="text"
                        required
                        placeholder="Digite o produto ou bipe o código..."
                        value={buscaProdutoVendaManual}
                        onFocus={() => setListaProdutosVendaAberta(true)}
                        onChange={(e) =>
                          handleDigitarOuBiparProdutoVenda(e.target.value)
                        }
                        onKeyDown={handleKeyDownBuscaVendaManual}
                      />
                    </label>

                    {produtoSelecionadoVendaManual && (
                      <small
                        style={{
                          display: "block",
                          marginTop: "4px",
                          color: "#0f766e",
                          fontWeight: 600,
                        }}
                      >
                        Selecionado: {produtoSelecionadoVendaManual.nome} (
                        {produtoSelecionadoVendaManual.estoque} disponíveis)
                      </small>
                    )}

                    {avisoLeitorVendaManual && (
                      <small
                        style={{
                          display: "block",
                          marginTop: "4px",
                          color: "#b91c1c",
                          fontWeight: 600,
                        }}
                      >
                        {avisoLeitorVendaManual}
                      </small>
                    )}

                    {listaProdutosVendaAberta && (
                      <div
                        style={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          zIndex: 40,
                          maxHeight: "210px",
                          overflowY: "auto",
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: "10px",
                          boxShadow: "0 12px 28px rgba(15, 23, 42, 0.16)",
                          marginTop: "4px",
                        }}
                      >
                        {produtosSugeridosVendaManual.length === 0 ? (
                          <div
                            style={{
                              padding: "10px 12px",
                              fontSize: "0.85rem",
                              color: "#64748b",
                            }}
                          >
                            Nenhum produto encontrado.
                          </div>
                        ) : (
                          produtosSugeridosVendaManual.map((p) => {
                            const semEstoque = Number(p.estoque || 0) <= 0;
                            const selecionado =
                              String(p.id) === String(novaVenda.produtoId);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                disabled={semEstoque}
                                onClick={() =>
                                  selecionarProdutoNaVendaManual(p)
                                }
                                style={{
                                  width: "100%",
                                  textAlign: "left",
                                  padding: "9px 12px",
                                  border: "none",
                                  borderBottom: "1px solid #f1f5f9",
                                  background: selecionado
                                    ? "#f0fdfa"
                                    : "#ffffff",
                                  color: semEstoque ? "#94a3b8" : "#0f172a",
                                  cursor: semEstoque
                                    ? "not-allowed"
                                    : "pointer",
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: "8px",
                                }}
                              >
                                <div>
                                  <strong style={{ display: "block" }}>
                                    {p.nome}
                                  </strong>
                                  <small style={{ color: "#64748b" }}>
                                    Cód:{" "}
                                    {p.codigo_barras ||
                                      obterCodigoReferenciaProduto(p)}{" "}
                                    • Estoque: {p.estoque}
                                  </small>
                                </div>
                                <span style={{ fontWeight: 700 }}>
                                  R$ {formatarMoeda(p.preco)}
                                </span>
                              </button>
                            );
                          })
                        )}
                        <div
                          style={{
                            padding: "6px 10px",
                            background: "#f8fafc",
                            textAlign: "right",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setListaProdutosVendaAberta(false)}
                            style={{
                              border: "none",
                              background: "transparent",
                              color: "#475569",
                              fontSize: "0.8rem",
                              cursor: "pointer",
                            }}
                          >
                            Fechar lista
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <label>
                    Valor da Venda (R$) *
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={novaVenda.valor}
                      onChange={(e) =>
                        setNovaVenda({ ...novaVenda, valor: e.target.value })
                      }
                    />
                  </label>
                </div>

                <div className="smartUpFormGrid">
                  <label>
                    Nome do Cliente *
                    <input
                      type="text"
                      required
                      placeholder="Ex: Maria Oliveira"
                      value={novaVenda.clienteNome}
                      onChange={(e) =>
                        setNovaVenda({
                          ...novaVenda,
                          clienteNome: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Status inicial
                    <select
                      value={novaVenda.status}
                      onChange={(e) =>
                        setNovaVenda({ ...novaVenda, status: e.target.value })
                      }
                    >
                      <option value="Pendente">Pendente</option>
                      <option value="Entregue">Entregue</option>
                    </select>
                  </label>
                </div>

                <div className="smartUpFormGrid">
                  <label>
                    Telefone / WhatsApp *
                    <input
                      type="tel"
                      required
                      placeholder="(41) 99999-9999"
                      value={novaVenda.clienteTelefone}
                      onChange={(e) =>
                        setNovaVenda({
                          ...novaVenda,
                          clienteTelefone: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    CPF *
                    <input
                      type="text"
                      required
                      placeholder="000.000.000-00"
                      value={novaVenda.clienteCpf}
                      onChange={(e) =>
                        setNovaVenda({
                          ...novaVenda,
                          clienteCpf: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <div className="falecidosBlock">
                  <div className="falecidosHeader">
                    <span>
                      Dados do(s) Falecido(s) ({novaVenda.falecidos.length}/
                      {MAX_FALECIDOS})
                    </span>
                    {novaVenda.falecidos.length < MAX_FALECIDOS && (
                      <button
                        type="button"
                        className="addFalecidoBtn"
                        onClick={adicionarFalecidoManual}
                      >
                        + Adicionar falecido
                      </button>
                    )}
                  </div>

                  {novaVenda.falecidos.map((falecido, index) => (
                    <div className="falecidoCard" key={index}>
                      <div className="falecidoCardTop">
                        <strong>Falecido {index + 1}</strong>
                        {novaVenda.falecidos.length > 1 && (
                          <button
                            type="button"
                            className="removeFalecidoBtn"
                            onClick={() => removerFalecidoManual(index)}
                          >
                            Remover
                          </button>
                        )}
                      </div>

                      <label>
                        Nome do Falecido
                        <input
                          type="text"
                          placeholder="Nome completo do falecido"
                          value={falecido.nome}
                          onChange={(e) =>
                            atualizarFalecidoManual(
                              index,
                              "nome",
                              e.target.value,
                            )
                          }
                        />
                      </label>

                      <div className="formRow">
                        <label>
                          Data de Nascimento
                          <input
                            type="date"
                            value={falecido.dataNascimento}
                            onChange={(e) =>
                              atualizarFalecidoManual(
                                index,
                                "dataNascimento",
                                e.target.value,
                              )
                            }
                          />
                        </label>
                        <label>
                          Data de Falecimento
                          <input
                            type="date"
                            value={falecido.dataFalecimento}
                            onChange={(e) =>
                              atualizarFalecidoManual(
                                index,
                                "dataFalecimento",
                                e.target.value,
                              )
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>

                <label>
                  Endereço / Local de Entrega *
                  <input
                    type="text"
                    required
                    placeholder="Rua, número, bairro, cidade"
                    value={novaVenda.clienteEndereco}
                    onChange={(e) =>
                      setNovaVenda({
                        ...novaVenda,
                        clienteEndereco: e.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Texto da Faixa / Gravação da Placa
                  <textarea
                    rows="2"
                    placeholder="Mensagem ou observações da venda..."
                    value={novaVenda.homenagem}
                    onChange={(e) =>
                      setNovaVenda({ ...novaVenda, homenagem: e.target.value })
                    }
                  />
                </label>

                <div className="smartUpModalFooter">
                  <button
                    type="button"
                    className="smartUpCancelBtn"
                    onClick={() => setModalNovaVendaAberto(false)}
                    disabled={salvandoVendaManual}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="smartUpPrimaryBtn"
                    disabled={salvandoVendaManual}
                  >
                    {salvandoVendaManual ? "Salvando..." : "Registrar venda"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL NOVO PRODUTO */}
        {modalNovoProdutoAberto && (
          <div className="smartUpModalOverlay no-print">
            <div className="smartUpModalBox">
              <div className="smartUpModalHead">
                <h2>Novo produto</h2>
                <button
                  type="button"
                  className="smartUpCloseBtn"
                  onClick={() => setModalNovoProdutoAberto(false)}
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleCadastrarProduto} className="smartUpForm">
                <div className="smartUpFormGrid">
                  <label>
                    Categoria
                    <select
                      value={novoProduto.categoria}
                      onChange={(e) =>
                        setNovoProduto({
                          ...novoProduto,
                          categoria: e.target.value,
                        })
                      }
                    >
                      <option value="coroa">Coroa de Flores</option>
                      <option value="placa">Placa de Homenagem</option>
                    </select>
                  </label>
                  <label>
                    Código de barras
                    <input
                      type="text"
                      placeholder="Ex: 7891234567890"
                      value={novoProduto.codigoBarras}
                      onChange={(e) =>
                        setNovoProduto({
                          ...novoProduto,
                          codigoBarras: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <label>
                  Nome do produto *
                  <input
                    type="text"
                    required
                    placeholder="Ex: Coroa de Flores Luxo Branca"
                    value={novoProduto.nome}
                    onChange={(e) =>
                      setNovoProduto({ ...novoProduto, nome: e.target.value })
                    }
                  />
                </label>

                <div className="smartUpFormGrid3">
                  <label>
                    Preço de Custo (R$)
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={novoProduto.precoCusto}
                      onChange={(e) =>
                        setNovoProduto({
                          ...novoProduto,
                          precoCusto: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Preço de Venda (R$) *
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={novoProduto.preco}
                      onChange={(e) =>
                        setNovoProduto({ ...novoProduto, preco: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Estoque inicial *
                    <input
                      type="number"
                      required
                      placeholder="0"
                      value={novoProduto.estoque}
                      onChange={(e) =>
                        setNovoProduto({
                          ...novoProduto,
                          estoque: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <label>
                  Foto do produto (enviar do seu computador)
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSelecionarArquivoNovo}
                  />
                </label>

                {previewNovoProduto && (
                  <div className="uploadPreviewBox">
                    <img src={previewNovoProduto} alt="Pré-visualização" />
                    <span>
                      {arquivoNovoProduto?.name || "Imagem selecionada"}
                    </span>
                  </div>
                )}

                <label>
                  Descrição
                  <textarea
                    rows="2"
                    placeholder="Detalhes da coroa ou placa..."
                    value={novoProduto.descricao}
                    onChange={(e) =>
                      setNovoProduto({
                        ...novoProduto,
                        descricao: e.target.value,
                      })
                    }
                  />
                </label>

                <div className="smartUpModalFooter">
                  <button
                    type="button"
                    className="smartUpCancelBtn"
                    onClick={() => setModalNovoProdutoAberto(false)}
                    disabled={salvandoProduto}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="smartUpPrimaryBtn"
                    disabled={salvandoProduto}
                  >
                    {salvandoProduto ? "Enviando..." : "Salvar produto"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL ATUALIZAR PRODUTO */}
        {produtoEditando && (
          <div className="smartUpModalOverlay no-print">
            <div className="smartUpModalBox">
              <div className="smartUpModalHead">
                <h2>Atualizar produto</h2>
                <button
                  type="button"
                  className="smartUpCloseBtn"
                  onClick={() => setProdutoEditando(null)}
                >
                  ✕
                </button>
              </div>
              <form
                onSubmit={handleSalvarEdicaoProduto}
                className="smartUpForm"
              >
                <div className="smartUpFormGrid">
                  <label>
                    Categoria
                    <select
                      value={produtoEditando.categoria}
                      onChange={(e) =>
                        setProdutoEditando({
                          ...produtoEditando,
                          categoria: e.target.value,
                        })
                      }
                    >
                      <option value="coroa">Coroa de Flores</option>
                      <option value="placa">Placa de Homenagem</option>
                    </select>
                  </label>
                  <label>
                    Código de barras
                    <input
                      type="text"
                      value={produtoEditando.codigo_barras || ""}
                      onChange={(e) =>
                        setProdutoEditando({
                          ...produtoEditando,
                          codigo_barras: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <label>
                  Nome do produto *
                  <input
                    type="text"
                    required
                    value={produtoEditando.nome}
                    onChange={(e) =>
                      setProdutoEditando({
                        ...produtoEditando,
                        nome: e.target.value,
                      })
                    }
                  />
                </label>

                <div className="smartUpFormGrid3">
                  <label>
                    Custo (R$)
                    <input
                      type="number"
                      step="0.01"
                      value={produtoEditando.preco_custo ?? 0}
                      onChange={(e) =>
                        setProdutoEditando({
                          ...produtoEditando,
                          preco_custo: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Venda (R$) *
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={produtoEditando.preco}
                      onChange={(e) =>
                        setProdutoEditando({
                          ...produtoEditando,
                          preco: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Estoque *
                    <input
                      type="number"
                      required
                      value={produtoEditando.estoque}
                      onChange={(e) =>
                        setProdutoEditando({
                          ...produtoEditando,
                          estoque: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <label>
                  Nova foto do produto (opcional)
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSelecionarArquivoEdicao}
                  />
                </label>

                {previewEdicao && (
                  <div className="uploadPreviewBox">
                    <img src={previewEdicao} alt="Pré-visualização" />
                    <span>
                      {arquivoEdicao ? arquivoEdicao.name : "Foto atual do item"}
                    </span>
                  </div>
                )}

                <label>
                  Descrição
                  <textarea
                    rows="2"
                    value={produtoEditando.descricao || ""}
                    onChange={(e) =>
                      setProdutoEditando({
                        ...produtoEditando,
                        descricao: e.target.value,
                      })
                    }
                  />
                </label>

                <div className="smartUpModalFooter">
                  <button
                    type="button"
                    className="smartUpCancelBtn"
                    onClick={() => setProdutoEditando(null)}
                    disabled={salvandoProduto}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="smartUpTealBtn"
                    disabled={salvandoProduto}
                  >
                    {salvandoProduto ? "Salvando..." : "Salvar alterações"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL ETIQUETA */}
        {etiquetaProduto && (
          <div className="smartUpModalOverlay">
            <div className="smartUpModalBox etiquetaBox">
              <div className="smartUpModalHead no-print">
                <h2>Etiqueta do Produto</h2>
                <button
                  type="button"
                  className="smartUpCloseBtn"
                  onClick={() => setEtiquetaProduto(null)}
                >
                  ✕
                </button>
              </div>
              <div className="etiquetaPreview">
                <strong>BOM ANJO ASSISTÊNCIA FUNERÁRIA</strong>
                <p>{etiquetaProduto.nome}</p>
                <CodigoBarrasSVG codigo={codigoEtiqueta} />
                {!etiquetaProduto.codigo_barras && (
                  <small
                    style={{
                      display: "block",
                      opacity: 0.75,
                      marginTop: "4px",
                    }}
                  >
                    Sem código de barras cadastrado — usando referência do item
                  </small>
                )}
                <strong style={{ display: "block", marginTop: "8px" }}>
                  R$ {formatarMoeda(etiquetaProduto.preco)}
                </strong>
              </div>
              <div className="smartUpModalFooter no-print">
                <button
                  type="button"
                  className="smartUpTealBtn"
                  onClick={() => window.print()}
                >
                  Imprimir etiqueta
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================
  // SITE PÚBLICO BOM ANJO + MODAL DE LOGIN (/login)
  // =========================================================
  return (
    <div className="site">
      <header className="header">
        <a href="#inicio" className="brand">
          <img src={logoBomAnjo} alt="Bom Anjo Assistência Funerária" />
          <div></div>
        </a>

        <nav className="nav">
          <a href="#inicio">Início</a>
          <a href="#planos">Planos</a>
          <a href="#coroas">Coroas</a>
          <a href="#placas">Placas</a>
          <a href="#clube">Clube</a>
          <a href="#diferenciais">Benefícios</a>
          <a href="#contato">Contato</a>
        </nav>

        <button
          className="headerButton"
          onClick={() =>
            abrirWhatsApp(
              "Olá, vim pelo site da Bom Anjo e gostaria de atendimento.",
            )
          }
        >
          Atendimento
        </button>
      </header>

      <main>
        <section id="inicio" className="hero">
          <div className="goldFrame"></div>

          <div className="heroText">
            <span className="tag">Desde 2001 • Plano Funeral Familiar</span>
            <h1>Proteção, amparo e tranquilidade para sua família.</h1>
            <p>
              Planos funerários familiares com cobertura completa, atendimento
              humanizado, homenagem em coroas e placas e benefícios exclusivos
              para associados Bom Anjo.
            </p>

            <div className="heroActions">
              <button
                onClick={() =>
                  abrirWhatsApp(
                    "Olá, vim pelo site da Bom Anjo e gostaria de conhecer os planos funerários familiares.",
                  )
                }
              >
                Conhecer planos
              </button>
              <a href="#coroas">Encomendar Coroas e Placas</a>
            </div>
          </div>

          <div className="heroCard">
            <img src={logoBomAnjo} alt="Bom Anjo" />
            <h3>Planos 2026</h3>
            <p>A partir de apenas</p>
            <strong>R$ 45,00</strong>
            <span></span>
            <button
              onClick={() =>
                abrirWhatsApp(
                  "Olá, quero saber mais sobre os planos da Bom Anjo.",
                )
              }
            >
              Falar no WhatsApp
            </button>
          </div>
        </section>

        <section id="planos" className="plansSection">
          <span className="tag">Planos de Assistência Funeral Familiar</span>
          <h2>Escolha o plano ideal para proteger quem você ama</h2>

          <div className="plans">
            {planos.map((plano) => (
              <div
                className={plano.destaque ? "plan featured" : "plan"}
                key={plano.nome}
              >
                <div className="planTop">
                  <span>{plano.selo}</span>
                  <h3>{plano.nome}</h3>
                </div>

                <div className="price">
                  <strong>{plano.preco}</strong>
                  <small>mensais</small>
                  <p>{plano.dia}</p>
                </div>

                <p className="planDesc">{plano.descricao}</p>

                <ul>
                  {plano.beneficios.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>

                <button
                  onClick={() =>
                    abrirWhatsApp(
                      `Olá, tenho interesse no ${plano.nome} da Bom Anjo. Pode me passar mais informações?`,
                    )
                  }
                >
                  Tenho interesse
                </button>
              </div>
            ))}
          </div>
        </section>

        <section id="coroas" className="storeSection">
          <span className="tag">Homenagens e Condolências</span>
          <h2>Coroas de Flores</h2>
          <p className="clubText">
            Selecione o modelo desejado para entrega imediata com faixa de
            homenagem personalizada.
          </p>

          {coroas.length === 0 ? (
            <p className="emptyStore">
              Nenhuma coroa cadastrada no momento. Entre em contato pelo
              WhatsApp.
            </p>
          ) : (
            <div className="storeGrid">
              {coroas.map((item) => {
                const esgotado = item.estoque <= 0;
                return (
                  <div className="storeCard" key={item.id}>
                    <div
                      className="storeImgWrapper"
                      role="button"
                      tabIndex={0}
                      title="Clique para ampliar a foto"
                      onClick={() =>
                        setImagemAmpliada({
                          src: item.imagem_url || IMAGEM_PADRAO,
                          nome: item.nome,
                          preco: item.preco,
                          item,
                          esgotado,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setImagemAmpliada({
                            src: item.imagem_url || IMAGEM_PADRAO,
                            nome: item.nome,
                            preco: item.preco,
                            item,
                            esgotado,
                          });
                        }
                      }}
                    >
                      <img src={item.imagem_url} alt={item.nome} />
                      <span
                        className={`stockBadge ${
                          esgotado ? "outOfStock" : ""
                        }`}
                      >
                        {esgotado
                          ? "Esgotado"
                          : `${item.estoque} disponíveis`}
                      </span>
                    </div>

                    <div className="storeInfo">
                      <h3>{item.nome}</h3>
                      <p>{item.descricao}</p>
                      <strong className="storePrice">
                        R$ {formatarMoeda(item.preco)}
                      </strong>

                      <button
                        disabled={esgotado}
                        onClick={() => abrirCheckoutProduto(item)}
                      >
                        {esgotado ? "Indisponível" : "Selecionar Coroa"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section id="placas" className="storeSection">
          <span className="tag">Eternizando Memórias</span>
          <h2>Placas de Homenagem</h2>
          <p className="clubText">
            Placas personalizadas com acabamento de alta durabilidade e gravação
            especial.
          </p>

          {placas.length === 0 ? (
            <p className="emptyStore">
              Nenhuma placa cadastrada no momento. Entre em contato pelo
              WhatsApp.
            </p>
          ) : (
            <div className="storeGrid">
              {placas.map((item) => {
                const esgotado = item.estoque <= 0;
                return (
                  <div className="storeCard" key={item.id}>
                    <div
                      className="storeImgWrapper"
                      role="button"
                      tabIndex={0}
                      title="Clique para ampliar a foto"
                      onClick={() =>
                        setImagemAmpliada({
                          src: item.imagem_url || IMAGEM_PADRAO,
                          nome: item.nome,
                          preco: item.preco,
                          item,
                          esgotado,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setImagemAmpliada({
                            src: item.imagem_url || IMAGEM_PADRAO,
                            nome: item.nome,
                            preco: item.preco,
                            item,
                            esgotado,
                          });
                        }
                      }}
                    >
                      <img src={item.imagem_url} alt={item.nome} />
                      <span
                        className={`stockBadge ${
                          esgotado ? "outOfStock" : ""
                        }`}
                      >
                        {esgotado
                          ? "Esgotado"
                          : `${item.estoque} disponíveis`}
                      </span>
                    </div>

                    <div className="storeInfo">
                      <h3>{item.nome}</h3>
                      <p>{item.descricao}</p>
                      <strong className="storePrice">
                        R$ {formatarMoeda(item.preco)}
                      </strong>

                      <button
                        disabled={esgotado}
                        onClick={() => abrirCheckoutProduto(item)}
                      >
                        {esgotado ? "Indisponível" : "Selecionar Placa"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section id="clube" className="clubSection">
          <span className="tag">Benefício exclusivo</span>
          <h2>Clube de Descontos Bom Anjo</h2>
          <p className="clubText">
            Sendo associado Bom Anjo, você participa de um grupo especial de
            descontos com empresas parceiras da nossa cidade.
          </p>

          <div className="clubGrid">
            {parceiros.map((parceiro) => (
              <div className="clubCard" key={parceiro.nome}>
                <img src={parceiro.imagem} alt={parceiro.nome} />
                <div>
                  <span>{parceiro.categoria}</span>
                  <h3>{parceiro.nome}</h3>
                  <p>Desconto especial para Bom Anjo.</p>
                  <button
                    className="partnerButton"
                    onClick={() =>
                      abrirWhatsApp(
                        `Olá, sou associado Bom Anjo e gostaria de saber mais sobre o desconto no parceiro ${parceiro.nome}.`,
                      )
                    }
                  >
                    Consultar desconto
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={() =>
              abrirWhatsApp(
                "Olá, sou associado Bom Anjo e gostaria de saber mais sobre o Clube de Descontos.",
              )
            }
          >
            Saber mais sobre o clube
          </button>
        </section>

        <section id="diferenciais" className="benefitsSection">
          <span className="tag">Incluso nos planos</span>
          <h2>Assistência completa para momentos delicados</h2>

          <div className="benefitsGrid">
            <div>
              <h3>Urna mortuária</h3>
              <p>
                Urna sextavada com visor, verniz brilho e acabamento conforme o
                plano escolhido.
              </p>
            </div>
            <div>
              <h3>Translado</h3>
              <p>
                Cobertura para Cerro Azul, Doutor Ulysses, Curitiba e região
                metropolitana.
              </p>
            </div>
            <div>
              <h3>Flores</h3>
              <p>
                Ornamentação, coroa de flores e faixa de homenagem
                personalizada.
              </p>
            </div>
            <div>
              <h3>Velório</h3>
              <p>
                Paramentação conforme religião, livro de presença e kit café.
              </p>
            </div>
            <div>
              <h3>Cobertura familiar</h3>
              <p>Titular, cônjuge, filhos, pai e mãe, sogro e sogra.</p>
            </div>
            <div>
              <h3>Atendimento humanizado</h3>
              <p>
                Equipe preparada para orientar sua família com respeito e
                discrição.
              </p>
            </div>
          </div>
        </section>

        <section id="contato" className="contact">
          <img src={logoBomAnjo} alt="Bom Anjo" />
          <h2>Fale com a Bom Anjo</h2>
          <p>Cuidado, respeito e amparo para sua família.</p>
          <button
            onClick={() =>
              abrirWhatsApp(
                "Olá, vim pelo site da Bom Anjo e gostaria de atendimento.",
              )
            }
          >
            Atendimento pelo WhatsApp
          </button>
        </section>
      </main>

      <footer>
        © 2026 Bom Anjo Assistência Funerária. Todos os direitos reservados.
      </footer>

      <button
        className="floatWhats"
        onClick={() =>
          abrirWhatsApp(
            "Olá, vim pelo site da Bom Anjo e gostaria de atendimento.",
          )
        }
      >
        WhatsApp
      </button>

      {/* VISUALIZAÇÃO DA FOTO AMPLIADA */}
      {imagemAmpliada && (
        <div
          className="lightboxOverlay"
          onClick={() => setImagemAmpliada(null)}
        >
          <div
            className="lightboxContent"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="lightboxCloseBtn"
              aria-label="Fechar foto"
              onClick={() => setImagemAmpliada(null)}
            >
              ✕
            </button>

            <img
              src={imagemAmpliada.src}
              alt={imagemAmpliada.nome}
              className="lightboxImg"
            />

            <div className="lightboxCaption">
              <div>
                <strong>{imagemAmpliada.nome}</strong>
                <div>R$ {formatarMoeda(imagemAmpliada.preco)}</div>
              </div>

              {!imagemAmpliada.esgotado && imagemAmpliada.item && (
                <button
                  type="button"
                  className="smartUpPrimaryBtn"
                  onClick={() => {
                    const prod = imagemAmpliada.item;
                    setImagemAmpliada(null);
                    abrirCheckoutProduto(prod);
                  }}
                >
                  Selecionar item
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CHECKOUT CLIENTE */}
      {produtoSelecionado && (
        <div className="modalOverlay">
          <div className="modalBox">
            <button
              className="closeModalBtn"
              onClick={() => setProdutoSelecionado(null)}
            >
              ✕
            </button>

            {!pedidoConcluido ? (
              <>
                <span className="tag">Finalizar Pedido</span>
                <h3>{produtoSelecionado.nome}</h3>
                <p className="modalPrice">
                  Valor: R$ {formatarMoeda(produtoSelecionado.preco)}
                </p>

                <form onSubmit={handleFinalizarCompra} className="modalForm">
                  <label>
                    Nome Completo do Comprador *
                    <input
                      type="text"
                      required
                      placeholder="Ex: João da Silva"
                      value={dadosCliente.nome}
                      onChange={(e) =>
                        setDadosCliente({
                          ...dadosCliente,
                          nome: e.target.value,
                        })
                      }
                    />
                  </label>

                  <div className="formRow">
                    <label>
                      Telefone / WhatsApp *
                      <input
                        type="tel"
                        required
                        placeholder="(41) 99999-9999"
                        value={dadosCliente.telefone}
                        onChange={(e) =>
                          setDadosCliente({
                            ...dadosCliente,
                            telefone: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label>
                      CPF *
                      <input
                        type="text"
                        required
                        placeholder="000.000.000-00"
                        value={dadosCliente.cpf}
                        onChange={(e) =>
                          setDadosCliente({
                            ...dadosCliente,
                            cpf: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>

                  {/* DADOS DOS FALECIDOS (ATÉ 4) */}
                  <div className="falecidosBlock">
                    <div className="falecidosHeader">
                      <span>
                        Dados do(s) Falecido(s) ({falecidos.length}/
                        {MAX_FALECIDOS})
                      </span>
                      {falecidos.length < MAX_FALECIDOS && (
                        <button
                          type="button"
                          className="addFalecidoBtn"
                          onClick={adicionarFalecido}
                        >
                          + Adicionar falecido
                        </button>
                      )}
                    </div>

                    {falecidos.map((falecido, index) => (
                      <div className="falecidoCard" key={index}>
                        <div className="falecidoCardTop">
                          <strong>Falecido {index + 1}</strong>
                          {falecidos.length > 1 && (
                            <button
                              type="button"
                              className="removeFalecidoBtn"
                              onClick={() => removerFalecido(index)}
                            >
                              Remover
                            </button>
                          )}
                        </div>

                        <label>
                          Nome do Falecido *
                          <input
                            type="text"
                            required
                            placeholder="Nome completo do falecido"
                            value={falecido.nome}
                            onChange={(e) =>
                              atualizarFalecido(index, "nome", e.target.value)
                            }
                          />
                        </label>

                        <div className="formRow">
                          <label>
                            Data de Nascimento
                            <input
                              type="date"
                              value={falecido.dataNascimento}
                              onChange={(e) =>
                                atualizarFalecido(
                                  index,
                                  "dataNascimento",
                                  e.target.value,
                                )
                              }
                            />
                          </label>

                          <label>
                            Data de Falecimento
                            <input
                              type="date"
                              value={falecido.dataFalecimento}
                              onChange={(e) =>
                                atualizarFalecido(
                                  index,
                                  "dataFalecimento",
                                  e.target.value,
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>

                  <label>
                    Endereço Completo (ou Local do Velório/Entrega) *
                    <input
                      type="text"
                      required
                      placeholder="Rua, número, bairro, cidade"
                      value={dadosCliente.endereco}
                      onChange={(e) =>
                        setDadosCliente({
                          ...dadosCliente,
                          endereco: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label>
                    Texto da Faixa / Gravação da Placa
                    <textarea
                      rows="2"
                      placeholder="Ex: Saudades eternas de seus familiares e amigos..."
                      value={dadosCliente.homenagem}
                      onChange={(e) =>
                        setDadosCliente({
                          ...dadosCliente,
                          homenagem: e.target.value,
                        })
                      }
                    />
                  </label>

                  <button type="submit" disabled={enviandoPedido}>
                    {enviandoPedido
                      ? "Registrando venda..."
                      : "Confirmar Pedido"}
                  </button>
                </form>
              </>
            ) : (
              <div className="orderSuccess">
                <span className="tag">Venda Registrada</span>
                <h3>Pedido Confirmado!</h3>
                <p>
                  Obrigado, <strong>{pedidoConcluido.cliente_nome}</strong>. Seu
                  pedido foi registrado e o estoque já foi atualizado.
                </p>
                <div className="receiptBox">
                  <p>
                    <strong>Item:</strong> {pedidoConcluido.produto_nome}
                  </p>
                  <p>
                    <strong>CPF:</strong> {pedidoConcluido.cliente_cpf}
                  </p>
                  <p>
                    <strong>Telefone:</strong> {pedidoConcluido.cliente_telefone}
                  </p>
                  <p>
                    <strong>Endereço:</strong> {pedidoConcluido.cliente_endereco}
                  </p>
                  {pedidoConcluido.falecidos?.length > 0 && (
                    <div>
                      <strong>Falecido(s):</strong>
                      {pedidoConcluido.falecidos.map((f, i) => (
                        <p key={i}>
                          • {f.nome} — Nasc.:{" "}
                          {formatarDataBR(f.dataNascimento)} | Falec.:{" "}
                          {formatarDataBR(f.dataFalecimento)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    const textoFalecidos = (pedidoConcluido.falecidos || [])
                      .map(
                        (f, i) =>
                          `Falecido ${i + 1}: ${f.nome} (Nasc.: ${formatarDataBR(
                            f.dataNascimento,
                          )} | Falec.: ${formatarDataBR(f.dataFalecimento)})`,
                      )
                      .join("\n");

                    abrirWhatsApp(
                      `Olá! Acabei de reservar pelo site:\n*Produto:* ${
                        pedidoConcluido.produto_nome
                      }\n*Nome:* ${pedidoConcluido.cliente_nome}\n*CPF:* ${
                        pedidoConcluido.cliente_cpf
                      }\n*Endereço:* ${
                        pedidoConcluido.cliente_endereco
                      }\n${textoFalecidos}\n*Homenagem:* ${
                        pedidoConcluido.mensagem_homenagem || "A combinar"
                      }`,
                    );
                  }}
                >
                  Enviar comprovante no WhatsApp
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {rotaAdminAtiva && !usuario && (
        <div className="modalOverlay">
          <div className="modalBox smallModal">
            <button className="closeModalBtn" onClick={fecharRotaAdmin}>
              ✕
            </button>
            <span className="tag">Acesso Restrito</span>
            <h3>Entrar no Sistema</h3>

            <form onSubmit={handleLogin} className="modalForm">
              <label>
                E-mail Administrativo
                <input
                  type="email"
                  required
                  value={emailLogin}
                  onChange={(e) => setEmailLogin(e.target.value)}
                  placeholder="admin@bomanjo.com.br"
                />
              </label>

              <label>
                Senha
                <input
                  type="password"
                  required
                  value={senhaLogin}
                  onChange={(e) => setSenhaLogin(e.target.value)}
                  placeholder="••••••••"
                />
              </label>

              {erroLogin && <p className="errorText">{erroLogin}</p>}

              <button type="submit">Entrar</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}