See Song

Making music accessible through synchronised visual resources.

See Song is a browser-based educational resource preparation application that transforms symbol-supported songboards into synchronised audiovisual resources.

Developed for music educators, specialist teachers and accessibility practitioners, See Song bridges the gap between static symbol-based resources and dynamic musical participation.

Live application: https://www.seesong.co.uk/resource-creator/

Try the [four-note warm-up](examples/four-note-warmup/README.md) with a ready-to-play recording and timed visual cues.

Features

- Import: Load symbol-supported PDFs, images and accompanying audio.
- Refine: Detect and adjust individual symbol tiles across pages of any grid size.
- Sequence: Construct continuous reading sequences across multiple pages, including repeated sections.
- Synchronise: Align individual symbols with music through interactive tapping and precise timeline editing.
- Visualise: Generate conveyor-style animations, follow-the-sheet highlighting and colour-coded musical rounds.
- Export: Produce synchronised video resources for subsequent educational use.
- Reconstruct: Import existing videos and recover audio and frames into an editable project.
- Save and share: Save a project file, or Save all to put the project, its board and its songs in one `.seesong` file that opens on any computer with nothing else.

Educational purpose

Traditional symbol-supported songboards provide visual access to lyrics and musical structures but do not inherently communicate timing, progression or repetition.

See Song enables educators to prepare resources that incorporate these elements, supporting visual predictability, musical sequencing, accessible participation and independent engagement.

The application is designed for resource preparation rather than requiring teachers to operate additional software during lessons.

Privacy by design

Resource processing takes place entirely within the browser.

PDFs, images, audio and video are processed locally on the user's device without requiring server-side processing of educational materials.

Technical architecture

See Song is built using TypeScript and Vite, incorporating browser-native media processing and open-source PDF, document and video-processing libraries.

The development infrastructure includes:

- Automated unit testing.
- Playwright end-to-end testing.
- Reproducible test fixtures.
- Performance benchmarking.
- Video frame comparison.
- Automated repository validation.

Development

git clone https://github.com/George4480/Widgit-app.git
cd Widgit-app
npm ci
npm run dev

Verification

npm run lint
npm run test:unit
npm run test:e2e
npm run build

Open-source development

Contributions are welcome in areas including:

- Browser and device compatibility.
- Accessible interface design.
- PDF and image processing.
- Audio synchronisation.
- Video encoding and export.
- Performance optimisation.
- Automated testing.
- Educational resource interoperability.

Third-party intellectual property

See Song is an independent application. Third-party symbols, educational materials, trademarks and imported resources remain subject to their respective ownership and licensing arrangements.

See Song is not affiliated with or endorsed by Widgit Software.

Project

- Application: https://www.seesong.co.uk/resource-creator/
- Source: https://github.com/George4480/Widgit-app
- Issues: https://github.com/George4480/Widgit-app/issues
- Maintainer: George Bunn

Licence

See Song's original source code is distributed under the MIT License. See "LICENSE" (LICENSE) for details.

Third-party dependencies, proprietary symbols, imported educational materials and trademarks remain subject to their respective licensing arrangements.
