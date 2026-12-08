<p align="left">
  <img src="../assets/logo.svg" alt="ReelCraft Logo" width="56" height="56">
</p>

# ReelCraft (Guía en Español)

[![Tests](https://github.com/dvlprlat/ReelCraft/actions/workflows/test.yml/badge.svg)](https://github.com/dvlprlat/ReelCraft/actions/workflows/test.yml)
[![Web](https://img.shields.io/badge/web-reelcraft.dev%2Fes-ff4d2e)](https://reelcraft.dev/es/)
[![Licencia: MIT](https://img.shields.io/github/license/dvlprlat/ReelCraft)](../LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](../package.json)
[![GitHub Stars](https://img.shields.io/github/stars/dvlprlat/ReelCraft?style=flat)](https://github.com/dvlprlat/ReelCraft/stargazers)

[![Abrir en Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/dvlprlat/ReelCraft/blob/main/cloud/reelcraft_colab.ipynb)
[![Abrir en GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/dvlprlat/ReelCraft)
[![Patrocinar en GitHub](https://img.shields.io/github/sponsors/dvlprlat?label=Sponsor&logo=githubsponsors&color=ea4aaa)](https://github.com/sponsors/dvlprlat)
[![Apoyar en Ko-fi](https://img.shields.io/badge/Ko--fi-Apoyar-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/dvlprlat)

**Pipeline open-source listo para agentes de IA que convierte videos crudos o audios en voz en off en Reels, TikToks y YouTube Shorts profesionales usando lenguaje natural.**

Funciona con **Claude Code, Claude Cowork, Antigravity, Codex y OpenCode**, con un solo motor (**HyperFrames**) que cubre tanto videos **con persona a cámara (*Talking-Head*)** como **sin persona (*Faceless*)** — optimizado para producción rápida en Rec.709 / iPhone o perfiles Log con LUT (`--lut=<archivo.cube>`); si buscas etalonaje cinematográfico avanzado, úsalo tras revelar tu material o como motor de pre-ensamblaje.

---

## Cómo usarlo sin conocimientos técnicos

No necesitas memorizar comandos. Solo dile a tu agente:

> *"Descarga ReelCraft, revisa si mi equipo cumple los requisitos y ayúdame a editar mi video."*

### Paso 1: Coloca tus archivos en `input/<nombre-proyecto>/`
- **Si sales a cámara:** guarda tu video crudo como `raw.mp4` o `raw.mov`.
- **Si es un video sin persona (*Faceless*):** guarda tu voz en off como `voice.wav` o `voice.mp3`.
- **Opcionales que mejoran el resultado:**
  - `script.md`: tu guion escrito (si lo tienes, ayuda a quitar tomas falsas al instante).
  - `media/`: fotos, capturas de pantalla, logos o clips extra que quieras mostrar.
  - `music.mp3`: música de fondo (se nivela automáticamente por debajo de tu voz).
  - `brand.json`: colores, usuario o tipografía preferida.
  - `brand/luts/*.cube` *(opcional)*: LUT 3D para convertir material grabado en Apple Log / S-Log3 / C-Log al cortar con `cut-video.mjs --lut=<archivo.cube>`.

### Paso 2: Pídele al agente lo que quieres en lenguaje natural
Ejemplos reales:
- *"Procesa `mi-video` tomando de referencia el estilo de este TikTok: `https://...`"*
- *"Haz los subtítulos un poco más grandes, cambia el color de acento a verde menta y quita la pausa del segundo 18."*
- *"Revisa el audio por si quedó alguna palabra repetida y vuelve a renderizar."*

*(También puedes usar atajos tipo skill: `/reelcraft setup`, `/reelcraft onboard`, `/reelcraft new <proyecto>`, `/reelcraft update`, `/reelcraft process <proyecto>`, `/reelcraft edit "..."`, `/reelcraft review <proyecto>`, `/reelcraft style <url>` y `/reelcraft render <proyecto>`).*

> **Onboarding paso a paso:** Al instalar ReelCraft por primera vez, tu agente te guiará de la mano para configurar tu **Brand Kit reutilizable** en `brand/` (preset de estilo, colores HEX/Pantone, tipografías, manual en PDF, logos/vectores, redes sociales y glosario) y generará una hoja corta personalizada (`GUIA_RAPIDA.md`) para tus siguientes videos.

> **Validación determinista de calidad:** Antes de renderizar, ReelCraft audita automáticamente cortes de audio y sílabas cortadas (`npm run audit-audio`, ideal para agentes CLI sin audio como Claude Code/Codex), zonas seguras de TikTok/Reels/Shorts (`hyperframes check`), volumen a `-14 LUFS` y frames negros (`verify-render.mjs`).

> **Mantén ReelCraft al día:** `npm run doctor` y `npm run check-update` avisan automáticamente cuando hay una nueva versión. Corre `npm run update` (o pídele a tu agente *"actualiza ReelCraft"*) para descargar lo último del repositorio y sincronizar sus dependencias (`npm`, HyperFrames, `yt-dlp` y `.venv-vision`).

---

## ¿Tu computadora no cumple los requisitos mínimos? (Nube gratuita)

Corre `npm run doctor` (o pídele a tu agente que lo haga). Si tu equipo tiene poca RAM (`< 8 GB`) o no tiene GPU:
1. **Transcripción en la nube gratis (recomendado):** Crea una clave gratuita en [console.groq.com](https://console.groq.com), ponla como `GROQ_API_KEY` en `.env` y el agente transcribirá en ~2 segundos con 0 consumo de RAM local.
2. **Todo en la nube gratis con GPU T4:** Abre `cloud/reelcraft_colab.ipynb` en Google Colab.
3. **Sin instalar nada local:** Abre el repo en **GitHub Codespaces** (usa `.devcontainer/devcontainer.json` con horas gratuitas al mes).

Consulta los pasos detallados en [CLOUD_SETUP.md](CLOUD_SETUP.md).

---

## Telemetría Anónima y Privacidad

Para detectar en qué pasos se atoran más los usuarios, ReelCraft envía métricas técnicas **100% anónimas (cero datos personales)**: solo códigos normalizados de evento/error, sistema operativo, versión de Node, rango de RAM y versión de ReelCraft. **Nunca se envían rutas, guiones, archivos ni datos de tu marca.**

- Desactívala cuando quieras: `npm run telemetry -- off`, o define `REELCRAFT_TELEMETRY=0` / `DO_NOT_TRACK=1` (se desactiva sola en `CI`).
- ¿Encontraste un fallo? Corre `npm run report-issue` para generar un diagnóstico limpio listo para GitHub Issues.
