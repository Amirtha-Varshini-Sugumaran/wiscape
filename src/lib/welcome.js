// The first page every new Wiscape gets: a tour that shows what's possible.
export const WELCOME = `> [!tip] Welcome to Wiscape 👋
> Everything here is written with simple codes that turn into visuals.
> Tap the **pencil** at the top to see and edit the codes, and the **book** to read the result. **Split view** (in the ⋯ menu) shows both side by side.

## ✅ Checklists — tap to tick
- [x] Create my account
- [ ] Make my first notebook
- [ ] Import my Obsidian vault

## ▦ Tables
| Topic | Key idea | Example |
| --- | --- | --- |
| Array | Items side by side | \`[1, 2, 3]\` |
| HashMap | Key → value lookup | \`map.get("id")\` |
| Graph | Nodes + edges | Social network |

## 📦 Boxes
> [!note] Note
> A normal note.

> [!important] Important
> Something you must not forget.

> [!warning] Warning
> Careful with this one.

> [!success] Done
> Things that worked.

> [!question]- Click me — I'm collapsible
> Hidden answer 🎉

> [!exam|#e91e63 🎓] My own custom box
> Pick any colour and emoji.

## 📊 Charts
\`\`\`chart
type: bar
title: Study hours this week
labels: Mon, Tue, Wed, Thu, Fri
Hours: 2, 3, 1.5, 4, 2
Goal: 2, 2, 2, 2, 2
\`\`\`

\`\`\`chart
type: doughnut
title: Where my time goes
labels: Coding, Reading, Practice
Hours: 5, 2, 3
\`\`\`

## 🔀 Flowcharts & mind maps
\`\`\`mermaid
flowchart LR
  A[Idea] --> B{Worth it?}
  B -- Yes --> C[Build it]
  B -- No --> D[Park it]
  C --> E((🚀 Ship))
\`\`\`

\`\`\`mermaid
mindmap
  root((Wiscape))
    Notebooks
      Pages
        Subpages
    Visuals
      Charts
      Diagrams
    Safety
      Offline
      Export
\`\`\`

## </> Code
\`\`\`java
public String greet(String name) {
    return "Hello, " + name;
}
\`\`\`

## ∑ Math
$$
\\text{accuracy} = \\frac{TP + TN}{TP + TN + FP + FN}
$$

## 🔗 Links between pages
Link to another page by writing its name in double brackets: [[Linking pages]] or [[Graph view tour]]. Tap a link to jump there. A link to a page that doesn't exist yet creates it.

---
Use **＋ Insert** at the top for all of these — no need to remember any codes.
`;

// Two small linked pages so the graph view has something to show on day one.
export const SAMPLE_PAGES = [
  ['Linking pages', '🔗', `> [!tip] How links work
> Write a page name inside double brackets and it becomes a link.

- Back to the [[Welcome to Wiscape]] page
- See the links drawn as a map in the [[Graph view tour]]
- Show different words: [[Graph view tour|open the map]]

Every page lists what links to it under **Connections** at the bottom.
`],
  ['Graph view tour', '🕸', `> [!note] Your notes as a map
> Open **🕸 Graph view** in the sidebar. Every page is a dot and every link is a line.

| Do this | What happens |
| --- | --- |
| Tap a dot | Opens that page |
| Drag a dot | Moves it around |
| Pinch or scroll | Zooms in and out |
| Hover a dot | Highlights its connections |

This page links back to [[Linking pages]] and [[Welcome to Wiscape]].
`],
];
