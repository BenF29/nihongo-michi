# 道 Michi · Aprende japonés

Aplicación web interactiva para aprender japonés desde cero, en español.

**[Abrir la aplicación](https://benf29.github.io/nihongo-michi/)**

## Qué incluye

- **Camino de aprendizaje**: 15 unidades y 52 lecciones en orden, que cubren todo el **JLPT N5** (los 104 kanji del N5 y otros 28, unas 820 palabras y toda su gramática). Empieza con hiragana y katakana, sigue con saludos y gramática básica (は・です, か, の, これ/それ/あれ), números, la hora, verbos en ます, partículas, el pasado, adjetivos い/な, あります/います, familia, forma て, 〜たい, habla casual y opiniones, y luego contadores y fechas, compras, comparaciones (より, いちばん), 〜くなる, la forma た (〜たことがある, 〜たり), もう/まだ, 前に/てから/後で, 〜ないでください, 〜なければなりません, できる/わかる, oraciones de relativo, 〜とき, 〜ながら, 何か/何も, しか, でしょう, direcciones, あげる/もらう/くれる y las expresiones de la vida diaria.
  - Ejercicios variados: opción múltiple, completar partículas, armar oraciones con fichas, escuchar (voz sintetizada), unir pares, escribir en romaji y diálogos que se revelan línea a línea.
  - Feedback inmediato que explica *por qué* una respuesta es correcta o no. Las preguntas falladas vuelven al final de la lección.
  - Cada lección usa solo palabras ya enseñadas más las nuevas (i+1), y recicla vocabulario anterior.
  - **Producción**: desde la unidad 4 las fichas se van retirando y hay que escribir las oraciones en japonés (kana, kanji o romaji, que se convierte solo). Las fichas quedan como ayuda a cambio de menos XP. El corrector acepta kanji o kana; una vocal larga de más o de menos cuenta como error, y te marca cuál.
  - **Dictados**: escuchar una oración y escribirla.
  - **⏩ Ya lo sé**: una prueba corta por unidad para saltar lo que ya sabes.
- **Simulacro JLPT N5**: examen completo con las tres secciones reales (文字・語彙 20 min, 文法・読解 40 min, 聴解), los mismos tipos de problema (もんだい 1–6 y los cuatro del 聴解), sin furigana en los kanji del N5 y con el audio sonando una sola vez. Al final da un puntaje estimado en la escala del JLPT (aprobado: 80/180), el detalle por tipo de problema y qué lecciones repasar. También se puede hacer una sola sección o practicar cada tipo de problema con corrección inmediata.
- **Lecturas graduadas**: 27 textos originales en 6 niveles, que se pueden leer o hacer en modo **🎧 Escuchar primero** (texto oculto, reproductor por oraciones), con preguntas de comprensión (opción múltiple, verdadero/falso y respuesta escrita en japonés o romaji). El feedback resalta la oración del texto donde está la respuesta. Cada lectura muestra qué porcentaje de sus palabras ya conoces.
- **Clips**: preguntas de 聴解 del JLPT N5 de simulacros publicados en YouTube, agrupadas por parte (課題理解, ポイント理解, 発話表現, 即時応答). Suena solo la pregunta, con los dibujos o alternativas del video a la vista; respondes y después ves el guión clicable con traducción, la parte clave resaltada y una explicación.
- **Diccionario clicable**: toca cualquier palabra japonesa para ver su significado, lectura, romaji, forma gramatical (p. ej. 食べました ← 食べる, pasado cortés) y los kanji que la componen. La furigana aparece solo en las palabras que todavía no aprendes y en las de tu última lección.
- **Repaso espaciado** (sistema Leitner: 1, 3, 7, 16, 35… días), tabla de kana, lista de kanji y vocabulario aprendido.
- **Perfiles**: varios usuarios por navegador, cada uno con su progreso, XP, racha diaria y meta. El progreso se guarda en `localStorage` y se puede exportar e importar con un código para cambiar de dispositivo.

En la app, la sección [Cómo funciona](https://benf29.github.io/nihongo-michi/#/metodo) explica la metodología y sus referencias.

## Voces

Los audios de pronunciación se generaron con [VOICEVOX](https://voicevox.hiroshiba.jp/): **VOICEVOX:春日部つむぎ** (voz principal) y **VOICEVOX:玄野武宏** (oraciones alternadas y personajes masculinos). Para regenerarlos después de cambiar el contenido:

```sh
docker run -d --rm --name voicevox -p 127.0.0.1:50021:50021 voicevox/voicevox_engine:cpu-latest
node tools/gen-audio.mjs   # crea solo los que faltan y borra los que ya no se usan
```

## Desarrollo

Es un sitio estático, sin dependencias ni paso de compilación (HTML, CSS y módulos de JavaScript).

```sh
python3 -m http.server 8000   # luego abre http://localhost:8000
node tools/validate.mjs       # valida el contenido (añade -w para ver advertencias)
node tools/n5-coverage.mjs    # qué kanji y palabras del N5 enseña el camino
node tools/check-clips.mjs    # ¿siguen en YouTube los videos de los clips?
```

El contenido vive en `js/data/`:

| Archivo | Contenido |
|---|---|
| `curriculum.js` | unidades y lecciones: qué kana, kanji y palabras introduce cada una |
| `vocab.js`, `vocab_extra.js` | diccionario |
| `kana.js`, `kanji.js` | caracteres con mnemotecnias |
| `kanji_alt.js` | escrituras con kanji que el corrector también acepta (面白い por おもしろい) |
| `lessons/uN.js` | los pasos de cada lección |
| `readings.js` | lecturas y preguntas |
| `clips.js` | preguntas de 聴解 en videos de YouTube: video, tramo, guión y pregunta |
| `exam/` | banco de preguntas del simulacro N5 |

El formato está documentado en [`docs/FORMATO.md`](docs/FORMATO.md). El validador comprueba que cada palabra exista en el diccionario, que cada lección use solo vocabulario y kana ya enseñados, y calcula la cobertura de vocabulario de cada lectura.
