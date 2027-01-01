SeeSong

Making music accessible through visual, musical and audiovisual resources.

SeeSong is an open-source, browser-based music education platform for creating, adapting and preparing accessible musical resources.

Developed from primary music classroom practice, SeeSong supports both specialist music teachers and generalist classroom teachers. It connects rhythm, pitch, conventional notation and synchronised audiovisual presentation, enabling musical material to be explored through different representations and prepared for differentiated teaching.

Live application: seesong.co.uk (https://seesong.co.uk)

Musical environments

SeeSong comprises four interconnected musical environments. Each can be used independently, while compatible musical material can be represented across environments.

Environment	Purpose

Rhythm	Explore, create and practise pulse, metre, rhythmic patterns, durations and rests through visual and conventional representations.
Pitch	Explore and create melodic sequences using bells, hand signs, solfège and written note names.
Notation	Create musical phrases on the stave, combining pitch and rhythm with key signatures, metre, rests, durations and ties.
See Song	Prepare synchronised audiovisual teaching resources from existing recordings, symbol-supported songboards, images and musical material.


The environments support both ready-made resources and independent creation. Teachers can choose the representation appropriate to their pupils' musical understanding without following a compulsory sequence of activities.

Musical interoperability

SeeSong is designed around the relationship between musical material and its representation.

- Present a compatible musical phrase through rhythm syllables, stave notation and bells in synchronised visual lanes.
- Isolate rhythm or pitch from compatible notated material for focused practice.
- View compatible melodic boards on the stave without silently changing their musical content.
- Develop visual resources that distinguish sounding notes, sustained notes, rests and metrical organisation.
- Reduce visual support progressively while retaining the underlying musical structure.

The aim is to make musical content reusable across teaching contexts, rather than requiring teachers to recreate the same material for each representation.

Ensemble

The Ensemble environment (https://www.seesong.co.uk/ensemble/) extends this approach from one musical phrase shown in several ways to multiple independent musical parts performed together.

Teachers can combine saved rhythm, pitch and notation boards within a shared musical timeline. Parts retain their own musical content and can have independent entry positions, repetitions, representations, sounds and volume settings.

Rehearsal controls enable a teacher to hear the complete arrangement, an individual part, or the remaining parts while retaining visual cues for the selected part.

Ensemble is under active development. A piece can be arranged, played, saved as a file, built from boards sent straight from the creation environments, and edited part by part. It can be made into videos for the class and for each group, and printed as a score and as each group's own part.

Audiovisual resource preparation

See Song supports the preparation of synchronised teaching resources from existing musical and visual material.

- Import: Load symbol-supported PDFs, images and accompanying audio.
- Refine: Detect and adjust individual symbol tiles across imported pages.
- Sequence: Construct continuous reading sequences, including repeated sections and multiple pages.
- Synchronise: Align visual material with recordings through interactive tapping and precise timing adjustments.
- Visualise: Generate conveyor-style animations, follow-the-sheet highlighting, visual musical lanes, rounds and canons.
- Adapt: Prepare different levels of visual scaffolding and compatible audio versions for differentiated practice.
- Export: Produce synchronised video resources and supported printable materials for subsequent educational use.
- Reconstruct: Recover audio and visual material from supported existing video formats into an editable project, where recoverable information is available.

Try the four-note warm-up (examples/four-note-warmup/README.md) for an example of a prepared resource with audio and timed visual cues.

Educational purpose

Music education requires pupils to develop an understanding of musical elements both independently and in combination. Conventional notation, auditory instruction and static symbol-based resources each provide different forms of access, but do not necessarily make musical timing, duration, repetition or the relationship between independent parts immediately apparent.

SeeSong supports teachers in preparing resources that make these relationships explicit through synchronised auditory and visual representations.

The platform is intended to support:

- Accessible participation and musical literacy.
- Visual predictability and understanding of musical structure.
- Independent exploration of rhythm and pitch.
- Progressive development of conventional notation skills.
- Differentiated rehearsal and ensemble participation.
- Resource preparation by teachers with varying levels of musical expertise.

Its central purpose is resource preparation. Teachers can create, adapt and export musical materials in advance, without being required to operate additional software while teaching a lesson. Ready-made practice activities also provide opportunities for independent musical exploration.

Project persistence and portability

Supported resources can be saved, reopened and adapted without recreating the original material.

SeeSong's portable .seesong package format can contain project data together with associated visual and audio assets, allowing compatible resources to be transferred between supported computers and browsers without separately locating the original media files.

Project loading identifies missing, unsupported or repaired information rather than silently concealing it. Original source material is retained where supported, and transformations are designed to avoid unintended modification of existing resources.

Privacy by design

PDFs, images, audio and video are processed locally within the user's browser. Educational media does not require server-side processing.

The application does not require teachers to upload their musical resources to a central file-processing service. Vercel Web Analytics is used separately for aggregate website usage measurement.

Technical architecture

SeeSong is built using TypeScript and Vite, incorporating browser-native media processing and open-source PDF, document and video-processing libraries.

The architecture includes:

- Musical data definitions for rhythmic and pitched material.
- Musical transformation and scheduling utilities.
- Stave notation and visual card rendering.
- Shared audiovisual preview and export components.
- Independent-part musical arrangement and playback infrastructure.
- Versioned project formats, asset portability and integrity validation.
- Browser-based audio, image, PDF and video processing.

Architectural development prioritises musical accuracy, non-destructive transformations, interoperability, backwards compatibility and maintainability. Existing musical and rendering infrastructure is reused where appropriate rather than recreated independently for each environment.

See architecture and interoperability documentation (docs/cohesion.md) for the development rationale, implementation stages and remaining work.

Development

Clone the repository and install dependencies:

git clone https://github.com/George4480/Widgit-app.git
cd Widgit-app
npm ci
npm run dev

Verification

npm run lint
npm run test:unit
npm run test:e2e
npm run build

The development and verification infrastructure includes automated unit testing, Playwright browser testing, reproducible musical and media fixtures, performance benchmarking, video frame comparison, regression testing and documented known defects.

Browser and device compatibility is actively tested. Support varies by browser and available media codecs, and physical-device verification remains an ongoing part of development.

Open-source development

Contributions are welcome, particularly in areas that improve the application's educational usefulness, accessibility, reliability and reuse.

Potential contribution areas include:

- Musical data interoperability and transformation.
- Accessible musical representations and interfaces.
- Browser and device compatibility.
- Audio scheduling and synchronisation.
- PDF, image and audiovisual processing.
- Rendering performance and video export reliability.
- Project persistence and resource portability.
- Automated testing and regression prevention.
- Educational resources, documentation and usability evaluation.

Proposed changes should preserve musical integrity and existing resources, and be accompanied by appropriate verification. Educators and accessibility practitioners are welcome to contribute feedback alongside software developers.

Third-party intellectual property

SeeSong is an independent application and is not affiliated with or endorsed by Widgit Software.

Third-party symbols, educational materials, trademarks, recordings, images and imported resources remain subject to their respective ownership and licensing arrangements. The source code licence does not grant rights to proprietary or third-party educational materials.

Project information

- Application: https://seesong.co.uk
- Source code: https://github.com/George4480/Widgit-app
- Issues: https://github.com/George4480/Widgit-app/issues
- Maintainer: George Bunn

Licence

SeeSong's original source code is distributed under the MIT License. See LICENSE for details.

Third-party dependencies, media assets, proprietary symbols, imported educational materials and trademarks remain subject to their respective licensing arrangements. The MIT licence for the source code does not extend automatically to those materials.