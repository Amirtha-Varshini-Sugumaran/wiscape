// The first page every new Wiscape gets: a tour that shows what's possible.
export const WELCOME = `> [!tip] Welcome to Wiscape 👋
> Everything here is written with simple codes that turn into visuals.
> Press **Write** at the top to see the codes, **Read** to see the result, or **Split** for both.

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
Link to another page like this: [[My first page]]. Click it and Wiscape creates the page if it doesn't exist yet.

---
Use **＋ Insert** at the top for all of these — no need to remember any codes.
`;
