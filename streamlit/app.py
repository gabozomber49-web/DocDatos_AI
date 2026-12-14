import os
from io import BytesIO

import pandas as pd
import streamlit as st
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pypdf import PdfReader

load_dotenv()

st.set_page_config(
    page_title="DocuDatos — Consulta de PDF y CSV con Gemini",
    page_icon="📄",
    layout="wide",
)

MODEL_ID = "gemini-4-hydrogen"


def extract_pdf_pages(file_bytes: bytes, file_name: str) -> tuple[str, list[dict]]:
    """Extrae el texto de un PDF página por página usando pypdf."""
    reader = PdfReader(BytesIO(file_bytes))
    pages = []
    sections = []

    for idx, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if not text:
            text = "(Página sin texto extraíble)"
        pages.append({"page": idx, "text": text, "words": len(text.split())})
        sections.append(f"--- [Página {idx} de {len(reader.pages)}] ---\n{text}")

    full_text = f"Archivo PDF: {file_name}\nTotal de páginas: {len(pages)}\n\n" + "\n\n".join(sections)
    return full_text, pages


def extract_csv_summary(file_bytes: bytes, file_name: str) -> tuple[str, pd.DataFrame, pd.DataFrame]:
    """Genera un resumen estadístico y tabular del CSV usando pandas."""
    df = pd.read_csv(BytesIO(file_bytes))
    stats_df = df.describe(include="all").transpose().fillna("—")

    summary_lines = [
        f"### Resumen general del CSV: {file_name}",
        f"- Filas totales: {len(df)}",
        f"- Columnas totales: {len(df.columns)}",
        f"- Columnas: {', '.join(map(str, df.columns))}",
        "",
        "### Estadísticas descriptivas (Pandas)",
        stats_df.to_markdown(),
        "",
        "### Datos tabulares",
        df.head(400).to_markdown(index=False),
    ]
    return "\n".join(summary_lines), df, stats_df


def build_system_instruction(file_name: str, file_type: str, context_text: str) -> str:
    label = "documento PDF" if file_type == "pdf" else "archivo CSV"
    return f"""Eres un analista documental y de datos estricto.
Tu ÚNICA fuente de verdad es el contenido del {label} "{file_name}" que se muestra abajo.

REGLAS OBLIGATORIAS:
1. Responde ÚNICAMENTE con base en la información, cifras y texto explícitos del archivo cargado.
2. NO uses conocimiento externo ni inventes datos faltantes.
3. Si la respuesta no aparece en el archivo, di exactamente: "Esta información no se encuentra en el archivo cargado."
4. Si es un PDF, cita el número de página (por ejemplo: [Página 2]).
5. Si es un CSV, cita las columnas y los valores exactos observados.
6. Responde en español con formato Markdown claro.

=== CONTENIDO DEL ARCHIVO ({file_name}) ===
{context_text[:140000]}
=== FIN DEL ARCHIVO ==="""


def ask_gemini(system_instruction: str, history: list[dict], question: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Falta la variable GEMINI_API_KEY en el archivo .env o entorno.")

    client = genai.Client(api_key=api_key)
    contents = []
    for turn in history[-10:]:
        role = "model" if turn["role"] == "assistant" else "user"
        contents.append(types.Content(role=role, parts=[types.Part.from_text(text=turn["content"])]))
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=question)]))

    response = client.models.generate_content(
        model=MODEL_ID,
        contents=contents,
        config=types.GenerateContentConfig(system_instruction=system_instruction),
    )
    return (response.text or "").strip()


def format_export(messages: list[dict], file_name: str, fmt: str) -> str:
    if fmt == "md":
        lines = [f"# Consulta sobre {file_name}", ""]
        for msg in messages:
            author = "Usuario" if msg["role"] == "user" else "Gemini"
            lines.append(f"## {author}\n\n{msg['content']}\n")
        return "\n".join(lines)

    lines = [f"CONSULTA SOBRE: {file_name}", "=" * 48, ""]
    for msg in messages:
        author = "USUARIO" if msg["role"] == "user" else "GEMINI"
        lines.append(f"[{author}]\n{msg['content']}\n")
    return "\n".join(lines)


st.title("DocuDatos — Consulta de PDF y CSV con Gemini")
st.caption("Arrastra un archivo .csv o .pdf y realiza preguntas estrictamente basadas en su contenido.")

if "messages" not in st.session_state:
    st.session_state.messages = []
if "active_file_key" not in st.session_state:
    st.session_state.active_file_key = None

col_left, col_right = st.columns([1, 1.4], gap="large")

with col_left:
    uploaded = st.file_uploader(
        "Sube o arrastra un archivo (.csv o .pdf)",
        type=["csv", "pdf"],
        accept_multiple_files=False,
    )

    context_text = ""
    file_type = ""

    if uploaded is not None:
        file_key = f"{uploaded.name}:{uploaded.size}"
        if st.session_state.active_file_key != file_key:
            st.session_state.active_file_key = file_key
            st.session_state.messages = []

        raw_bytes = uploaded.getvalue()
        if uploaded.name.lower().endswith(".pdf"):
            file_type = "pdf"
            context_text, pages = extract_pdf_pages(raw_bytes, uploaded.name)
            st.success(f"PDF procesado: {len(pages)} páginas extraídas.")
            selected_page = st.selectbox(
                "Inspeccionar página",
                options=[p["page"] for p in pages],
                format_func=lambda n: f"Página {n}",
            )
            page_data = pages[selected_page - 1]
            st.text_area(
                f"Texto extraído — Página {selected_page}",
                value=page_data["text"],
                height=340,
            )
        else:
            file_type = "csv"
            context_text, df, stats_df = extract_csv_summary(raw_bytes, uploaded.name)
            st.success(f"CSV procesado: {len(df)} filas · {len(df.columns)} columnas.")
            tab_stats, tab_data = st.tabs(["Resumen estadístico", "Vista tabular"])
            with tab_stats:
                st.dataframe(stats_df, use_container_width=True)
            with tab_data:
                st.dataframe(df.head(100), use_container_width=True)

with col_right:
    if uploaded is None:
        st.info("Carga un archivo .csv o .pdf en el panel izquierdo para iniciar el chat.")
    else:
        header_cols = st.columns([2, 1, 1])
        with header_cols[0]:
            st.subheader("Chat sobre el archivo")
        if st.session_state.messages:
            with header_cols[1]:
                st.download_button(
                    label="Descargar .txt",
                    data=format_export(st.session_state.messages, uploaded.name, "txt"),
                    file_name=f"resumen_{uploaded.name}.txt",
                    mime="text/plain",
                    use_container_width=True,
                )
            with header_cols[2]:
                st.download_button(
                    label="Descargar .md",
                    data=format_export(st.session_state.messages, uploaded.name, "md"),
                    file_name=f"resumen_{uploaded.name}.md",
                    mime="text/markdown",
                    use_container_width=True,
                )

        for idx, msg in enumerate(st.session_state.messages):
            with st.chat_message(msg["role"]):
                st.markdown(msg["content"])
                if msg["role"] == "assistant":
                    dl_col1, dl_col2, _ = st.columns([1, 1, 3])
                    with dl_col1:
                        st.download_button(
                            "Guardar .txt",
                            data=msg["content"],
                            file_name=f"respuesta_{idx + 1}.txt",
                            mime="text/plain",
                            key=f"txt_{idx}",
                        )
                    with dl_col2:
                        st.download_button(
                            "Guardar .md",
                            data=msg["content"],
                            file_name=f"respuesta_{idx + 1}.md",
                            mime="text/markdown",
                            key=f"md_{idx}",
                        )

        prompt = st.chat_input("Escribe tu pregunta sobre el archivo...")
        if prompt:
            st.session_state.messages.append({"role": "user", "content": prompt})
            with st.chat_message("user"):
                st.markdown(prompt)

            with st.chat_message("assistant"):
                with st.spinner("Consultando documento con Gemini..."):
                    try:
                        sys_inst = build_system_instruction(uploaded.name, file_type, context_text)
                        answer = ask_gemini(sys_inst, st.session_state.messages[:-1], prompt)
                        st.markdown(answer)
                        st.session_state.messages.append({"role": "assistant", "content": answer})
                        st.rerun()
                    except Exception as exc:
                        st.error(f"No se pudo completar la consulta: {exc}")
