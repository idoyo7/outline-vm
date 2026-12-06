import { setVmRenderer } from "@shared/editor/lib/vmDiagram";
import "./vm-editor.css";

// The engine and its styles load on first use, so documents without VM
// diagrams do not pay for them. Registered before any editor is created.
setVmRenderer(async (element, language, text) => {
  const { renderVmDiagram } = await import("./render");
  renderVmDiagram(element, language, text);
});
