import { setVmRenderer } from "@shared/editor/lib/vmDiagram";
import "./vm-editor.css";

// The engine and its styles load on first use, so documents without VM
// diagrams do not pay for them. Registered before any editor is created.
setVmRenderer(async (language, text, isCurrent) => {
  const { renderVmDiagram } = await import("./render");
  // Edits that piled up while the chunk loaded: only the latest is drawn.
  if (isCurrent && !isCurrent()) {
    return undefined;
  }
  return renderVmDiagram(language, text);
});
