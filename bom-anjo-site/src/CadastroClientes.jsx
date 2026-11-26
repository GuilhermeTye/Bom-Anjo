import React, { useState, useEffect, useCallback } from "react";
import Papa from "papaparse";
import * as pdfjsLib from "pdfjs-dist";
import {
  FileSpreadsheet,
  FileText,
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  Search,
  Trash2,
  Upload,
  Users,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { supabase } from "./supabaseClient";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

const POR_PAGINA = 50;

function normalizarDataBR(valor) {
  if (!valor) return null;
  const match = String(valor).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dia, mes, ano] = match;
  return `${ano}-${mes}-${dia}`;
}

function limparTelefone(tel) {
  if (!tel) return null;
  const digits = String(tel).replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

function limparCPF(cpf) {
  if (!cpf) return null;
  const digits = String(cpf).replace(/\D/g, "");
  if (!digits || /^0+$/.test(digits)) return null;
  return digits;
}

function formatarCPF(cpf) {
  if (!cpf) return "";
  const d = String(cpf).replace(/\D/g, "").slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function formatarTelefone(tel) {
  if (!tel) return "";
  const d = String(tel).replace(/\D/g, "").slice(0, 11);
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  if (d.length === 9) return d.replace(/(\d{5})(\d{4})/, "$1-$2");
  if (d.length === 8) return d.replace(/(\d{4})(\d{4})/, "$1-$2");
  return tel;
}

function ehLinhaCabecalhoOuPacote(linha) {
  if (
    linha.startsWith("Pegasus") ||
    linha.startsWith("Empresa ") ||
    linha.startsWith("Relação de Contratos") ||
    linha.startsWith("Gerado por:") ||
    linha.startsWith("Emissão:") ||
    linha.startsWith("Total de Contratos") ||
    linha.startsWith("Filia") ||
    /^Pacote:\s*/i.test(linha) ||
    /^(N°|Nº|Nome Titular|Grau|Parentesco|Grau Parentesco|CPF|Data Venda|Data|\d{1,3})$/i.test(
      linha
    )
  ) {
    return true;
  }

  // Linhas que contêm cabeçalhos de colunas do relatório Pegasus (ex: "... Nº Nome Titular Grau" ou "Parentesco CPF Data Venda Data")
  if (
    /\b(Nome Titular|Grau Parentesco|Data Venda)\b/i.test(linha) ||
    /\bN[°º]\s+Nome\s+Titular\b/i.test(linha) ||
    /^Parentesco\s+CPF\s+Data/i.test(linha)
  ) {
    return true;
  }

  return false;
}

function limparNomeExtraido(nome) {
  return String(nome || "")
    .replace(/\bN[°º]\s+Nome\s+Titular.*$/i, "")
    .replace(/\bParentesco\s+CPF\s+Data.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseClientesDoPDF(textoCompleto) {
  const linhas = textoCompleto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const registrosBrutos = [];
  let atual = null;

  for (const linha of linhas) {
    if (ehLinhaCabecalhoOuPacote(linha)) {
      continue;
    }

    if (/^Contatos\b/i.test(linha) || /^Telefone:/i.test(linha)) {
      if (atual) {
        const telMatch = linha.match(/Telefone:\s*([^(T]*?(?:\(\d{2}\)\s*)?[\d\s-]{8,})?/i);
        const tel2Match = linha.match(/Telefone 2:\s*([^(C]*?(?:\(\d{2}\)\s*)?[\d\s-]{8,})?/i);
        const celMatch = linha.match(/Celular:\s*(.+)$/i);

        atual.telefone = limparTelefone(telMatch?.[1]);
        atual.telefone_2 = limparTelefone(tel2Match?.[1]);
        atual.celular = limparTelefone(celMatch?.[1]);
      }
      continue;
    }

    const inicioLinha = linha.match(/^\d+\s+(.*)$/);
    if (inicioLinha) {
      if (atual) {
        atual.nome = limparNomeExtraido(atual.nome);
        if (atual.nome) registrosBrutos.push(atual);
      }

      let resto = inicioLinha[1].trim();
      let dataCadastro = null;
      const datasMatch = resto.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s*$/);
      if (datasMatch) {
        dataCadastro = normalizarDataBR(datasMatch[2]);
        resto = resto.slice(0, datasMatch.index).trim();
      }

      let cpf = null;
      const cpfMatch = resto.match(/(\d{3}\.[\d.]+-?\d*|\d{2,3}\.\d{3}\.\d{3}-?\d*)\s*$/);
      if (cpfMatch) {
        cpf = limparCPF(cpfMatch[1]);
        resto = resto.slice(0, cpfMatch.index).trim();
      }

      atual = {
        nome: limparNomeExtraido(resto) || "SEM NOME",
        cpf,
        data_cadastro: dataCadastro,
        telefone: null,
        telefone_2: null,
        celular: null,
      };
    } else if (atual && !linha.includes("Telefone:")) {
      atual.nome = limparNomeExtraido(`${atual.nome} ${linha}`);
    }
  }

  if (atual) {
    atual.nome = limparNomeExtraido(atual.nome);
    if (atual.nome) registrosBrutos.push(atual);
  }

  const mapaUnicos = new Map();
  for (const item of registrosBrutos) {
    if (!item.nome || item.nome === "SEM NOME" && !item.cpf) continue;
    const chave = item.cpf ? `cpf:${item.cpf}` : `nome:${item.nome.toUpperCase()}`;
    const existente = mapaUnicos.get(chave);

    if (!existente) {
      mapaUnicos.set(chave, item);
    } else {
      mapaUnicos.set(chave, {
        ...existente,
        cpf: existente.cpf || item.cpf,
        telefone: existente.telefone || item.telefone,
        telefone_2: existente.telefone_2 || item.telefone_2,
        celular: existente.celular || item.celular,
        data_cadastro: existente.data_cadastro || item.data_cadastro,
      });
    }
  }

  return Array.from(mapaUnicos.values());
}

async function extrairTextoPDF(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let textoTotal = "";

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const linhasMap = new Map();
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 4) * 4;
      const x = item.transform[4];
      if (!linhasMap.has(y)) linhasMap.set(y, []);
      linhasMap.get(y).push({ x, str: item.str.trim() });
    }

    const ysOrdenados = Array.from(linhasMap.keys()).sort((a, b) => b - a);
    for (const y of ysOrdenados) {
      const linha = linhasMap
        .get(y)
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str)
        .join(" ");
      textoTotal += linha + "\n";
    }
  }

  return textoTotal;
}

const ClienteLinha = React.memo(function ClienteLinha({ cliente, onExcluir }) {
  return (
    <tr>
      <td><strong>{cliente.nome}</strong></td>
      <td className="barcodeCell">{formatarCPF(cliente.cpf) || "—"}</td>
      <td>{formatarTelefone(cliente.telefone) || "—"}</td>
      <td>{formatarTelefone(cliente.celular) || "—"}</td>
      <td>{cliente.data_cadastro || "—"}</td>
      <td>
        <button
          type="button"
          onClick={() => onExcluir(cliente.id)}
          className="btnExcluir cliIconBtn"
        >
          <Trash2 size={14} />
          Excluir
        </button>
      </td>
    </tr>
  );
});

export default function CadastroClientes() {
  const [form, setForm] = useState({
    nome: "",
    cpf: "",
    telefone: "",
    telefone_2: "",
    celular: "",
    data_cadastro: new Date().toISOString().split("T")[0],
  });

  const [clientes, setClientes] = useState([]);
  const [totalBanco, setTotalBanco] = useState(0);
  const [totalFiltrado, setTotalFiltrado] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [busca, setBusca] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [previewImportacao, setPreviewImportacao] = useState([]);
  const [origemArquivo, setOrigemArquivo] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);

  const contarClientesBanco = useCallback(async () => {
    const { count, error } = await supabase
      .from("clientes")
      .select("id", { count: "exact", head: true });

    if (!error && typeof count === "number") {
      setTotalBanco(count);
    }
  }, []);

  const carregarClientes = useCallback(
    async (termoBusca = "", paginaAtual = 1) => {
      setBuscando(true);
      const limpo = termoBusca.trim();
      const digitos = limpo.replace(/\D/g, "");
      const inicio = (paginaAtual - 1) * POR_PAGINA;
      const fim = inicio + POR_PAGINA - 1;

      let query = supabase
        .from("clientes")
        .select("id, nome, cpf, telefone, celular, data_cadastro", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(inicio, fim);

      if (limpo) {
        const filtros = [`nome.ilike.%${limpo}%`];
        if (digitos) {
          filtros.push(`cpf.ilike.%${digitos}%`);
          filtros.push(`telefone.ilike.%${digitos}%`);
          filtros.push(`celular.ilike.%${digitos}%`);
        } else {
          filtros.push(`cpf.ilike.%${limpo}%`);
        }
        query = query.or(filtros.join(","));
      }

      const [{ data, count, error }] = await Promise.all([query, contarClientesBanco()]);

      if (!error && data) {
        setClientes(data);
        setTotalFiltrado(typeof count === "number" ? count : data.length);
      }
      setBuscando(false);
    },
    [contarClientesBanco]
  );

  useEffect(() => {
    setPagina(1);
  }, [busca]);

  useEffect(() => {
    const timer = setTimeout(() => {
      carregarClientes(busca, pagina);
    }, 200);

    return () => clearTimeout(timer);
  }, [busca, pagina, carregarClientes]);

  const totalPaginas = Math.max(1, Math.ceil(totalFiltrado / POR_PAGINA));

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "cpf") {
      setForm((prev) => ({ ...prev, cpf: formatarCPF(value) }));
    } else if (["telefone", "telefone_2", "celular"].includes(name)) {
      setForm((prev) => ({ ...prev, [name]: formatarTelefone(value) }));
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSalvarManual = async (e) => {
    e.preventDefault();
    setLoading(true);
    setStatusMsg(null);

    const payload = {
      nome: form.nome.trim().toUpperCase(),
      cpf: limparCPF(form.cpf),
      telefone: limparTelefone(form.telefone),
      telefone_2: limparTelefone(form.telefone_2),
      celular: limparTelefone(form.celular),
      data_cadastro: form.data_cadastro || null,
    };

    const { error } = payload.cpf
      ? await supabase.from("clientes").upsert(payload, { onConflict: "cpf" })
      : await supabase.from("clientes").insert(payload);

    setLoading(false);
    if (error) {
      setStatusMsg({ tipo: "erro", texto: `Erro ao salvar cliente: ${error.message}` });
    } else {
      setStatusMsg({ tipo: "sucesso", texto: "Cliente salvo com sucesso!" });
      setForm({
        nome: "",
        cpf: "",
        telefone: "",
        telefone_2: "",
        celular: "",
        data_cadastro: new Date().toISOString().split("T")[0],
      });
      setPagina(1);
      carregarClientes(busca, 1);
    }
  };

  const handleExcluirCliente = useCallback(
    async (id) => {
      if (!window.confirm("Deseja realmente excluir este cliente?")) return;
      setClientes((prev) => prev.filter((c) => c.id !== id));
      setTotalFiltrado((prev) => Math.max(0, prev - 1));
      const { error } = await supabase.from("clientes").delete().eq("id", id);
      if (error) {
        carregarClientes(busca, pagina);
      } else {
        contarClientesBanco();
      }
    },
    [busca, pagina, carregarClientes, contarClientesBanco]
  );

  const handleImportarCSV = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: ({ data }) => {
        const mapeados = data
          .map((row) => ({
            nome: String(row.nome || row.nome_titular || row["Nome Titular"] || row["Nome"] || "")
              .trim()
              .toUpperCase(),
            cpf: limparCPF(row.cpf || row["CPF"]),
            telefone: limparTelefone(row.telefone || row["Telefone"]),
            telefone_2: limparTelefone(row.telefone_2 || row["Telefone 2"]),
            celular: limparTelefone(row.celular || row["Celular"]),
            data_cadastro:
              normalizarDataBR(row.data_cadastro || row["Data"]) ||
              row.data_cadastro ||
              new Date().toISOString().split("T")[0],
          }))
          .filter((item) => item.nome);

        setOrigemArquivo(`CSV: ${file.name}`);
        setPreviewImportacao(mapeados);
      },
      error: (err) => {
        setStatusMsg({ tipo: "erro", texto: `Falha ao ler CSV: ${err.message}` });
      },
    });

    e.target.value = "";
  };

  const handleImportarPDF = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setStatusMsg(null);

    try {
      const texto = await extrairTextoPDF(file);
      const lista = parseClientesDoPDF(texto);
      setOrigemArquivo(`PDF: ${file.name}`);
      setPreviewImportacao(lista);
      setStatusMsg({
        tipo: "sucesso",
        texto: `${lista.length} clientes extraídos do PDF. Revise a prévia e confirme.`,
      });
    } catch (err) {
      setStatusMsg({ tipo: "erro", texto: `Erro ao ler PDF: ${err.message}` });
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const confirmarImportacaoNoBanco = async () => {
    if (!previewImportacao.length) return;
    setLoading(true);
    setStatusMsg(null);

    const comCPF = previewImportacao.filter((c) => c.cpf);
    const semCPF = previewImportacao.filter((c) => !c.cpf);
    const tamanhoLote = 250;

    for (let i = 0; i < comCPF.length; i += tamanhoLote) {
      const lote = comCPF.slice(i, i + tamanhoLote);
      const { error } = await supabase.from("clientes").upsert(lote, { onConflict: "cpf" });
      if (error) {
        setLoading(false);
        setStatusMsg({ tipo: "erro", texto: `Erro ao importar clientes com CPF: ${error.message}` });
        return;
      }
    }

    for (let i = 0; i < semCPF.length; i += tamanhoLote) {
      const lote = semCPF.slice(i, i + tamanhoLote);
      const { error } = await supabase.from("clientes").insert(lote);
      if (error) {
        setLoading(false);
        setStatusMsg({ tipo: "erro", texto: `Erro ao importar clientes sem CPF: ${error.message}` });
        return;
      }
    }

    setLoading(false);
    setStatusMsg({
      tipo: "sucesso",
      texto: `${previewImportacao.length} clientes importados com sucesso!`,
    });
    setPreviewImportacao([]);
    setOrigemArquivo("");
    setPagina(1);
    carregarClientes(busca, 1);
  };

  return (
    <div className="credPage">
      <div className="credBanner">
        <div>
          <span className="credBannerTag">Bom Anjo Assistência Funerária</span>
          <h1>Cadastro de Clientes</h1>
          <p>Registro manual ou importação em lote por planilha CSV e relatório PDF</p>
        </div>

        <div className="cliImportGroup">
          <label className="cliImportBtn csv">
            <FileSpreadsheet size={16} />
            <span>Importar CSV</span>
            <input type="file" accept=".csv,text/csv" onChange={handleImportarCSV} hidden />
          </label>

          <label className="cliImportBtn pdf">
            <FileText size={16} />
            <span>Importar PDF</span>
            <input type="file" accept=".pdf,application/pdf" onChange={handleImportarPDF} hidden />
          </label>
        </div>
      </div>

      <div className="cliCountBar">
        <div className="cliCountCard">
          <Users size={20} />
          <div>
            <span>Total de Clientes na Base</span>
            <strong>{totalBanco}</strong>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className={`cliAlert ${statusMsg.tipo === "sucesso" ? "ok" : "err"}`}>
          {statusMsg.tipo === "sucesso" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{statusMsg.texto}</span>
        </div>
      )}

      {previewImportacao.length > 0 && (
        <div className="smartUpTableCard">
          <div className="cliCardHeaderRow">
            <div>
              <div className="cliCardTitle">Prévia da Importação ({origemArquivo})</div>
              <small className="cliCardSub">
                {previewImportacao.length} registros prontos para salvar no banco
              </small>
            </div>
            <div className="actionBtnsGroup">
              <button
                type="button"
                className="smartUpCancelBtn"
                onClick={() => {
                  setPreviewImportacao([]);
                  setOrigemArquivo("");
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="smartUpPrimaryBtn cliIconBtn"
                disabled={loading}
                onClick={confirmarImportacaoNoBanco}
              >
                <Upload size={16} />
                {loading ? "Importando..." : "Confirmar Importação"}
              </button>
            </div>
          </div>

          <div className="smartUpTableWrap cliPreviewScroll">
            <table className="smartUpTable">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>CPF</th>
                  <th>Telefone</th>
                  <th>Telefone 2</th>
                  <th>Celular</th>
                  <th>Cadastro</th>
                </tr>
              </thead>
              <tbody>
                {previewImportacao.slice(0, 60).map((item, idx) => (
                  <tr key={`${item.nome}-${idx}`}>
                    <td><strong>{item.nome}</strong></td>
                    <td className="barcodeCell">{formatarCPF(item.cpf) || "—"}</td>
                    <td>{formatarTelefone(item.telefone) || "—"}</td>
                    <td>{formatarTelefone(item.telefone_2) || "—"}</td>
                    <td>{formatarTelefone(item.celular) || "—"}</td>
                    <td>{item.data_cadastro || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="cliFormCard">
        <div className="cliFormHeader">
          <h2>Novo Cliente</h2>
          <span>Preencha os dados do titular para cadastrar ou atualizar pelo CPF</span>
        </div>

        <form onSubmit={handleSalvarManual} className="smartUpForm">
          <div className="cliFormGridTop">
            <label>
              Nome Completo *
              <input
                type="text"
                name="nome"
                required
                value={form.nome}
                onChange={handleChange}
                placeholder="Nome completo do cliente"
              />
            </label>

            <label>
              CPF
              <input
                type="text"
                name="cpf"
                value={form.cpf}
                onChange={handleChange}
                placeholder="000.000.000-00"
              />
            </label>
          </div>

          <div className="cliFormGridBottom">
            <label>
              Telefone
              <input
                type="text"
                name="telefone"
                value={form.telefone}
                onChange={handleChange}
                placeholder="(41) 3333-3333"
              />
            </label>

            <label>
              Telefone 2
              <input
                type="text"
                name="telefone_2"
                value={form.telefone_2}
                onChange={handleChange}
                placeholder="(41) 3333-3333"
              />
            </label>

            <label>
              Celular
              <input
                type="text"
                name="celular"
                value={form.celular}
                onChange={handleChange}
                placeholder="(41) 99999-9999"
              />
            </label>

            <label>
              Data de Cadastro
              <input
                type="date"
                name="data_cadastro"
                value={form.data_cadastro}
                onChange={handleChange}
              />
            </label>
          </div>

          <div className="cliFormActions">
            <button
              type="submit"
              disabled={loading}
              className="smartUpPrimaryBtn cliIconBtn"
            >
              <UserPlus size={16} />
              {loading ? "Salvando..." : "Salvar Cliente"}
            </button>
          </div>
        </form>
      </div>

      <div className="smartUpTableCard">
        <div className="cliCardHeaderRow">
          <div className="cliCardTitle">
            {busca.trim()
              ? `Resultados (${totalFiltrado}) / ${totalBanco} no total`
              : `Clientes Cadastrados (${totalBanco}) — Pág. ${pagina}/${totalPaginas}`}
          </div>

          <div className="cliSearchWrap">
            <Search size={16} className="cliSearchIcon" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, CPF ou telefone..."
            />
          </div>
        </div>

        <div className="smartUpTableWrap">
          <table className="smartUpTable">
            <thead>
              <tr>
                <th>Nome</th>
                <th>CPF</th>
                <th>Telefone</th>
                <th>Celular</th>
                <th>Cadastro</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {buscando ? (
                <tr>
                  <td colSpan={6} className="emptyRow">
                    Buscando clientes...
                  </td>
                </tr>
              ) : clientes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="emptyRow">
                    Nenhum cliente encontrado.
                  </td>
                </tr>
              ) : (
                clientes.map((cliente) => (
                  <ClienteLinha
                    key={cliente.id}
                    cliente={cliente}
                    onExcluir={handleExcluirCliente}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalFiltrado > POR_PAGINA && (
          <div className="cliCardHeaderRow">
            <span className="cliCardSub">
              Mostrando {clientes.length} de {totalFiltrado} clientes
            </span>
            <div className="actionBtnsGroup">
              <button
                type="button"
                className="smartUpCancelBtn cliIconBtn"
                disabled={pagina <= 1 || buscando}
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
                Anterior
              </button>
              <button
                type="button"
                className="smartUpCancelBtn cliIconBtn"
                disabled={pagina >= totalPaginas || buscando}
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
              >
                Próxima
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}