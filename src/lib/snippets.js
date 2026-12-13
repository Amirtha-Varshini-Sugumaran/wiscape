// Ready-made blocks for the Insert menu. Everything is plain Markdown,
// so notes stay readable in Obsidian or any text editor.

const callout = (type, title) => `\n> [!${type}] ${title}\n> Write here\n`;

export const SNIPPETS = [
  { group: 'Basics', items: [
    { icon: 'H', label: 'Heading', text: '\n## Heading\n' },
    { icon: '☑', label: 'Checklist', text: '\n- [ ] First thing\n- [ ] Second thing\n- [x] Done thing\n' },
    { icon: '•', label: 'Bullet list', text: '\n- Point one\n- Point two\n  - Sub point\n' },
    { icon: '▦', label: 'Table', text: '\n| Topic | Key idea | Example |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n' },
    { icon: '—', label: 'Divider', text: '\n---\n' },
    { icon: '</>', label: 'Code block', text: '\n```python\nprint("hello")\n```\n' },
    { icon: '🔗', label: 'Link to page', text: '[[Page name]]' },
    { icon: '🖼', label: 'Image', action: 'image' },
  ]},
  { group: 'Boxes', items: [
    { icon: '📝', label: 'Note box', text: callout('note', 'Note') },
    { icon: '❗', label: 'Important box', text: callout('important', 'Important') },
    { icon: '💡', label: 'Tip box', text: callout('tip', 'Tip') },
    { icon: '⚠️', label: 'Warning box', text: callout('warning', 'Warning') },
    { icon: '🛑', label: 'Danger box', text: callout('danger', 'Danger') },
    { icon: '✅', label: 'Success box', text: callout('success', 'Done') },
    { icon: '❓', label: 'Question box', text: callout('question', 'Question') },
    { icon: '📌', label: 'Example box', text: callout('example', 'Example') },
    { icon: '📋', label: 'Summary box', text: callout('summary', 'Summary') },
    { icon: '💬', label: 'Quote box', text: callout('quote', 'Quote') },
    { icon: '🔽', label: 'Collapsible box', text: '\n> [!info]- Click to open\n> Hidden until you open it\n' },
    { icon: '🎨', label: 'Custom box', text: '\n> [!exam|#e91e63 🎓] My own box\n> Change the colour and emoji in the first line\n' },
  ]},
  { group: 'Visuals', items: [
    { icon: '📊', label: 'Bar chart', text: '\n```chart\ntype: bar\ntitle: Study hours\nlabels: Mon, Tue, Wed, Thu, Fri\nHours: 2, 3, 1.5, 4, 2\nGoal: 2, 2, 2, 2, 2\n```\n' },
    { icon: '📈', label: 'Line chart', text: '\n```chart\ntype: line\ntitle: Progress\nlabels: Week 1, Week 2, Week 3, Week 4\nScore: 40, 55, 62, 80\n```\n' },
    { icon: '🥧', label: 'Pie chart', text: '\n```chart\ntype: pie\ntitle: Time split\nlabels: Coding, Reading, Practice\nHours: 5, 2, 3\n```\n' },
    { icon: '🕸', label: 'Radar chart', text: '\n```chart\ntype: radar\ntitle: Skills\nlabels: Java, Python, SQL, AWS, React\nMe: 8, 7, 7, 6, 5\n```\n' },
    { icon: '🔀', label: 'Flowchart', text: '\n```mermaid\nflowchart TD\n  A[Start] --> B{Decision?}\n  B -- Yes --> C[Do this]\n  B -- No --> D[Do that]\n  C --> E[End]\n  D --> E\n```\n' },
    { icon: '🧠', label: 'Mind map', text: '\n```mermaid\nmindmap\n  root((Topic))\n    Idea one\n      Detail\n    Idea two\n    Idea three\n```\n' },
    { icon: '🔁', label: 'Sequence diagram', text: '\n```mermaid\nsequenceDiagram\n  Client->>Server: Request\n  Server-->>Client: Response\n```\n' },
    { icon: '🗓', label: 'Timeline', text: '\n```mermaid\ntimeline\n  title My journey\n  2023 : Junior engineer\n  2024 : MSc\n  2026 : Next role\n```\n' },
    { icon: '🧱', label: 'Class diagram', text: '\n```mermaid\nclassDiagram\n  class Animal {\n    +String name\n    +speak()\n  }\n  Animal <|-- Dog\n```\n' },
    { icon: '🗃', label: 'Database (ER) diagram', text: '\n```mermaid\nerDiagram\n  USER ||--o{ ORDER : places\n  ORDER ||--|{ ITEM : contains\n```\n' },
    { icon: '📅', label: 'Gantt / plan', text: '\n```mermaid\ngantt\n  title Plan\n  dateFormat YYYY-MM-DD\n  section Study\n  Arrays :a1, 2026-12-14, 3d\n  Graphs :after a1, 4d\n```\n' },
    { icon: '∑', label: 'Math formula', text: '\n$$\nE = mc^2\n$$\n' },
  ]},
];
