# Scoring Engine Details

The scoring engine (`src/core/scoringEngine.ts`) computes a **0–100** score for every vacancy relative to the active user profile. Custom weights can optionally be provided in `config/scoring.json`.

## Dimensions & Default Weights

| Dimension | `busqueda_activa` | `carrera_ideal` | Formula |
| :--- | :---: | :---: | :--- |
| **Compatibility** | `0.45` | `0.55` | `(matchedSkills / totalVacancySkills) * 100` |
| **Transferability** | `0.30` | `0.25` | `matched > 0 ? min(100, (matched / total) * 60 + 20) : 0` |
| **Growth** | `0.25` | `0.20` | `junior → 90`, `mid → 70`, `senior → 50` |
| **Strategic Bonus** | `+15` | `+15` | Added when employer matches tech/data/software keywords |
| **Risk Penalty** | `-10` / `-15` | `-15` / `-15` | Subtracted per missing mandatory skill and seniority mismatch |

```text
finalScore = clamp(0, 100, rawScore + strategic - riskPenalty)
```

## Classification & Recommendations (`src/core/recommendationEngine.ts`)

1. **Match Type (`classifyMatch`)**:
   - `directa`: Title matches any of the user's `targetRoles` or configured `directaKeywords` in `config/match-rules.json`.
   - `transferible`: Title matches `transferibleKeywords` OR `compatibility >= 50%`.
   - `baja_relacion`: All other postings.

2. **Recommendation (`getRecommendation`)**:
   - Returns `IGNORAR` immediately if title matches `avoidKeywords` or is clearly senior for a junior profile.
   - Otherwise maps `(score, missingSkills, matchType, searchMode)` to `APLICAR`, `PREPARAR`, `REVISAR`, or `IGNORAR`.

3. **Automatic Rescoring**:
   - Uploading or syncing a CV (`POST /api/profile/save` or `npm run cv:sync`) triggers `rescoreAllVacancies()` so all stored vacancies reflect the updated profile immediately.
