# Carpeta de CV (`cv/`)

Coloca aquí tu hoja de vida en formato **PDF** (por ejemplo `cv/mi-cv.pdf`).

> **Privacidad garantizada**: `.gitignore` ignora automáticamente todos los archivos `cv/*.pdf`, por lo que tu CV nunca se subirá a GitHub.

## Cómo sincronizar tu CV con JobMirror

1. Guarda tu archivo PDF dentro de esta carpeta (`cv/`).
2. Ejecuta:

```bash
npm run cv:sync
```

También puedes pasar una ruta específica:

```bash
npm run cv:sync -- "C:\ruta\a\tu-cv.pdf"
```

### ¿Qué actualiza automáticamente `npm run cv:sync`?
- Extrae nombre, seniority, años de experiencia, educación, ubicaciones, roles objetivo y skills del PDF.
- Guarda o actualiza tu perfil en SQLite (`Profile`).
- Sincroniza `config/search-profile.json` como respaldo local.
- **Re-calcula el score (0–100)** de todas las vacantes ya almacenadas con base en tu nuevo perfil.
