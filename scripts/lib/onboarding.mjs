import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT_DEFAULT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function loadStylePresets(repoRoot = REPO_ROOT_DEFAULT) {
  const presetsPath = path.join(repoRoot, "templates", "style-presets.json");
  return JSON.parse(readFileSync(presetsPath, "utf8"));
}

export function sanitizeSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseCsvList(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Inspect whether the creator has already configured their reusable `brand/` kit
 * and/or created any project folders under `input/`.
 */
export function detectOnboardingState(rootDir) {
  const brandProfilePath = path.join(rootDir, "brand", "profile.json");
  const hasBrandProfile = existsSync(brandProfilePath);

  const inputDir = path.join(rootDir, "input");
  let projectSlugs = [];
  if (existsSync(inputDir)) {
    projectSlugs = readdirSync(inputDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("."))
      .map((d) => d.name)
      .sort();
  }

  return {
    hasBrandProfile,
    hasProjects: projectSlugs.length > 0,
    projectSlugs,
    needsOnboarding: !hasBrandProfile || projectSlugs.length === 0,
  };
}

/**
 * Read `brand/profile.json` if present; returns null otherwise.
 */
export function readBrandProfile(rootDir) {
  const p = path.join(rootDir, "brand", "profile.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Build a Whisper/Groq `--prompt` seed from `brand/profile.json` glossary terms.
 */
export function readBrandGlossaryPrompt(rootDir) {
  const profile = readBrandProfile(rootDir);
  const terms = Array.isArray(profile?.glossary) ? profile.glossary.map((t) => String(t).trim()).filter(Boolean) : [];
  if (terms.length === 0) return "";
  return terms.join(", ");
}

/**
 * Construct a normalized `brand/profile.json` object from a preset + user overrides.
 */
export function buildBrandProfile(options = {}, repoRoot = REPO_ROOT_DEFAULT) {
  const presets = loadStylePresets(repoRoot);
  const presetId = presets[options.preset] ? options.preset : "editorial-clean";
  const base = presets[presetId];
  const lang = options.lang === "en" ? "en" : "es";

  const palette = {
    ...base.palette,
    ...(options.background ? { background: options.background } : {}),
    ...(options.text ? { text: options.text } : {}),
    ...(options.accent ? { accent: options.accent } : {}),
    ...(options.secondaryAccent ? { secondaryAccent: options.secondaryAccent } : {}),
    pantone: parseCsvList(options.pantone),
  };

  const typography = {
    ...base.typography,
    ...(options.headingFont ? { heading: options.headingFont } : {}),
    ...(options.accentFont ? { accent: options.accentFont } : {}),
    ...(options.captionFont ? { captions: options.captionFont } : {}),
  };

  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    language: lang,
    brandName: options.name || (lang === "es" ? "Mi Marca" : "My Brand"),
    handle: options.handle || "",
    preset: presetId,
    palette,
    typography,
    assets: {
      manualDir: "brand/manual",
      logosDir: "brand/logos",
      fontsDir: "brand/fonts",
      musicDir: "brand/music",
      mediaDir: "brand/media",
    },
    tone: options.tone || "",
    pacing: options.pacing || base.pacing,
    captionStyle: options.captionStyle || base.captionStyle,
    removeFillers: options.removeFillers !== false,
    avoid: parseCsvList(options.avoid),
    glossary: parseCsvList(options.glossary),
    defaultCta: options.cta || "",
    musicVibe: options.musicVibe || "",
    platforms: parseCsvList(options.platforms).length
      ? parseCsvList(options.platforms)
      : ["tiktok", "instagram-reels", "youtube-shorts"],
    socialLinks: parseCsvList(options.socials),
    referenceUrls: parseCsvList(options.references),
  };
}

/**
 * Create the reusable `brand/` workspace structure and `brand/profile.json`.
 */
export function initBrandWorkspace(rootDir, options = {}, repoRoot = REPO_ROOT_DEFAULT) {
  const brandDir = path.join(rootDir, "brand");
  const subdirs = ["manual", "logos", "fonts", "music", "media"];
  for (const sub of subdirs) {
    mkdirSync(path.join(brandDir, sub), { recursive: true });
  }

  const profilePath = path.join(brandDir, "profile.json");
  const alreadyExists = existsSync(profilePath);
  if (alreadyExists && !options.force) {
    return { created: false, skipped: true, profilePath, profile: readBrandProfile(rootDir) };
  }

  const profile = buildBrandProfile(options, repoRoot);
  writeFileSync(profilePath, JSON.stringify(profile, null, 2) + "\n");
  return { created: true, skipped: false, profilePath, profile };
}

/**
 * Create `input/<slug>/` with friendly starter files for non-technical creators.
 */
export function initProjectWorkspace(rootDir, rawSlug, { mode = "talking-head", lang = "es" } = {}) {
  const slug = sanitizeSlug(rawSlug);
  if (!slug) {
    throw new Error("Project slug is required (e.g. `mi-primer-reel`).");
  }

  const normalizedMode = mode === "faceless" ? "faceless" : "talking-head";
  const projectDir = path.join(rootDir, "input", slug);
  const mediaDir = path.join(projectDir, "media");
  mkdirSync(mediaDir, { recursive: true });

  const createdFiles = [];
  const writeIfMissing = (relPath, content) => {
    const full = path.join(projectDir, relPath);
    if (!existsSync(full)) {
      writeFileSync(full, content);
      createdFiles.push(relPath);
    }
  };

  writeIfMissing("media/.gitkeep", "");

  if (lang === "en") {
    const primaryMedia =
      normalizedMode === "faceless"
        ? "- voice.wav / voice.mp3 / voice.m4a  (your voiceover recording — REQUIRED)"
        : "- raw.mp4 / raw.mov                  (your unedited camera video — REQUIRED)";
    writeIfMissing(
      "README.txt",
      `ReelCraft Project Folder: input/${slug}/\n` +
        `Mode: ${normalizedMode}\n\n` +
        `Drop your files here:\n` +
        `${primaryMedia}\n` +
        `- script.md                           (optional: paste your script or bullet points)\n` +
        `- references.txt                      (optional: 1-2 TikTok/Reels/Shorts links you like)\n` +
        `- media/                              (optional: photos, screenshots, logos, B-roll clips)\n` +
        `- music.mp3                           (optional: background music track)\n\n` +
        `Your global brand settings in brand/profile.json are loaded automatically.\n` +
        `When ready, tell your AI agent: "Process ${slug}"\n`
    );
    writeIfMissing("script.md", `# Script — ${slug}\n\nPaste your script or key talking points here (optional).\n`);
    writeIfMissing("references.txt", "# Paste 1-2 TikTok, Instagram Reels, or YouTube Shorts URLs for visual style inspiration:\n");
  } else {
    const primaryMedia =
      normalizedMode === "faceless"
        ? "- voice.wav / voice.mp3 / voice.m4a  (tu grabación de voz en off — OBLIGATORIO)"
        : "- raw.mp4 / raw.mov                  (tu video grabado en crudo — OBLIGATORIO)";
    writeIfMissing(
      "README.txt",
      `Carpeta de proyecto ReelCraft: input/${slug}/\n` +
        `Modo: ${normalizedMode === "faceless" ? "Sin cámara (Faceless)" : "A cámara (Talking-Head)"}\n\n` +
        `Coloca aquí tus archivos:\n` +
        `${primaryMedia}\n` +
        `- script.md                           (opcional: pega tu guion o ideas principales)\n` +
        `- references.txt                      (opcional: 1-2 links de TikTok/Reels/Shorts de referencia)\n` +
        `- media/                              (opcional: fotos, capturas, logos o clips extra)\n` +
        `- music.mp3                           (opcional: música de fondo)\n\n` +
        `Tu identidad base de brand/profile.json se usa automáticamente.\n` +
        `Cuando estés listo, dile a tu agente: "Procesa ${slug}"\n`
    );
    writeIfMissing("script.md", `# Guion — ${slug}\n\nPega aquí tu guion o los puntos clave de tu video (opcional).\n`);
    writeIfMissing("references.txt", "# Pega 1-2 links de TikTok, Instagram Reels o YouTube Shorts cuyo estilo te guste:\n");
  }

  return { slug, mode: normalizedMode, projectDir, createdFiles };
}

/**
 * Render a short, 1-page personalized user guide (GUIA_RAPIDA.md / QUICK_GUIDE.md).
 */
export function renderQuickGuide(profile, langOverride) {
  const lang = langOverride === "en" || langOverride === "es" ? langOverride : profile?.language === "en" ? "en" : "es";
  const brandName = profile?.brandName || (lang === "es" ? "Tu Marca" : "Your Brand");
  const handle = profile?.handle ? ` (${profile.handle})` : "";
  const preset = profile?.preset || "editorial-clean";
  const accent = profile?.palette?.accent || "#ff4d2e";
  const bg = profile?.palette?.background || "#0b0c0e";
  const headingFont = profile?.typography?.heading || "Manrope";
  const pantoneLine =
    profile?.palette?.pantone?.length > 0 ? ` · Pantone: ${profile.palette.pantone.join(", ")}` : "";
  const glossaryLine =
    profile?.glossary?.length > 0 ? profile.glossary.join(", ") : lang === "es" ? "Sin términos extra todavía" : "None yet";

  if (lang === "en") {
    return [
      `# ReelCraft Quick Guide — ${brandName}${handle}`,
      "",
      "> Your short, jargon-free cheat sheet for producing videos with your AI agent.",
      "",
      "## Your Brand Kit (Saved in `brand/`)",
      `- **Style preset:** \`${preset}\` · **Accent:** \`${accent}\` · **Background:** \`${bg}\`${pantoneLine}`,
      `- **Main font:** ${headingFont}`,
      `- **Brand glossary (captions):** ${glossaryLine}`,
      "- **Reusable folders:** drop PDF manuals in `brand/manual/`, logos/vectors in `brand/logos/`, custom fonts in `brand/fonts/`, music in `brand/music/`, and reusable photos/B-roll in `brand/media/`.",
      "",
      "## 3 Steps to Make Your Next Video",
      "1. **Tell your agent to start a new video:**",
      '   > *"Let\'s make a new video called `my-next-reel`."*',
      "2. **Drop your files into `input/<video-name>/`** (or paste them in chat):",
      "   - **On camera:** `raw.mp4` or `raw.mov`",
      "   - **Voiceover only:** `voice.mp3` or `voice.wav`",
      "   - **Optional:** `script.md` (your script), `media/` (photos/clips), `music.mp3`, plus 1–2 TikTok/Reels links you love.",
      "3. **Review and approve:** your agent will show you the clean transcript and a visual preview before exporting the final MP4 to `out/<video-name>.mp4`.",
      "",
      "## Useful Phrases You Can Say Anytime",
      '- *"Make the captions bigger and change the highlight color."*',
      '- *"Remove the pause around second 18 and check for any stutters."*',
      '- *"Update my Brand Kit with this new logo / Pantone color / PDF manual."*',
      '- *"Check if there is a newer version of ReelCraft and update it."*',
      "",
    ].join("\n");
  }

  return [
    `# Guía Rápida de ReelCraft — ${brandName}${handle}`,
    "",
    "> Tu hoja de referencia corta (sin tecnicismos) para crear videos con tu agente de IA.",
    "",
    "## Tu Brand Kit Base (guardado en `brand/`)",
    `- **Estilo base:** \`${preset}\` · **Color acento:** \`${accent}\` · **Fondo:** \`${bg}\`${pantoneLine}`,
    `- **Tipografía principal:** ${headingFont}`,
    `- **Glosario de marca (subtítulos):** ${glossaryLine}`,
    "- **Carpetas reutilizables:** guarda tu manual PDF en `brand/manual/`, logos/vectores en `brand/logos/`, tipografías en `brand/fonts/`, música en `brand/music/` y fotos/B-roll recurrente en `brand/media/`.",
    "",
    "## 3 Pasos para Hacer tu Próximo Video",
    "1. **Dile a tu agente que quieres empezar un video nuevo:**",
    '   > *"Quiero hacer un video nuevo llamado `mi-proximo-reel`."*',
    "2. **Coloca tus archivos en `input/<nombre-del-video>/`** (o pégalos en el chat):",
    "   - **Si sales a cámara:** `raw.mp4` o `raw.mov`",
    "   - **Si es solo voz (Faceless):** `voice.mp3` o `voice.wav`",
    "   - **Opcional:** `script.md` (tu guion), `media/` (fotos/capturas/clips), `music.mp3` y 1–2 links de TikTok/Reels que te gusten.",
    "3. **Revisa y aprueba:** tu agente te mostrará el texto limpio y una vista previa antes de exportar el video final en `out/<nombre-del-video>.mp4`.",
    "",
    "## Frases Útiles que Puedes Decirle a tu Agente",
    '- *"Haz los subtítulos un poco más grandes y cambia el color de acento."*',
    '- *"Quita la pausa del segundo 18 y revisa si quedó alguna muletilla."*',
    '- *"Actualiza mi Brand Kit con este logo / color Pantone / manual en PDF."*',
    '- *"Revisa si hay una versión más nueva de ReelCraft y actualízala."*',
    "",
  ].join("\n");
}

/**
 * Write `GUIA_RAPIDA.md` (ES) or `QUICK_GUIDE.md` (EN) at the workspace root.
 */
export function writeQuickGuide(rootDir, { lang } = {}) {
  const profile = readBrandProfile(rootDir);
  const resolvedLang = lang === "en" || lang === "es" ? lang : profile?.language === "en" ? "en" : "es";
  const filename = resolvedLang === "en" ? "QUICK_GUIDE.md" : "GUIA_RAPIDA.md";
  const outPath = path.join(rootDir, filename);
  const content = renderQuickGuide(profile, resolvedLang);
  writeFileSync(outPath, content);
  return { filename, outPath, lang: resolvedLang };
}
