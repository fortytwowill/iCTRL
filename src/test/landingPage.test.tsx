import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "i18next";
import { render, screen } from "./render";
import LandingPage from "@/pages/LandingPage";

/**
 * The landing copy once promised import tools and accurate per-project costing,
 * neither of which exists. These pin the corrected wording in every shipped
 * language so it cannot drift back into a claim the product does not meet.
 */
function renderLanding() {
  return render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe("landing page claims (English)", () => {
  it("does not promise import tools in the spreadsheet FAQ", () => {
    renderLanding();

    expect(screen.getByText("Can I migrate from my current spreadsheet?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Not yet built in. You can add your items, vendors and locations through the inventory screens, then start tracking movements from there.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/import tools/i)).toBeNull();
  });

  it("describes project allocation without promising costing", () => {
    renderLanding();

    expect(screen.getByText("Project allocation")).toBeInTheDocument();
    expect(
      screen.getByText("Assign items and record movements against a project or job."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/accurate costing/i)).toBeNull();
  });
});

describe("landing page claims (French)", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("does not promise import tools in the spreadsheet FAQ", async () => {
    await i18n.changeLanguage("fr");
    renderLanding();

    expect(screen.getByText("Puis-je migrer depuis mon tableur actuel?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pas encore intégré. Vous pouvez ajouter vos articles, fournisseurs et emplacements depuis les écrans d’inventaire, puis suivre les mouvements à partir de là.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/outils d’import/i)).toBeNull();
  });

  it("describes project allocation without promising costing", async () => {
    await i18n.changeLanguage("fr");
    renderLanding();

    expect(screen.getByText("Affectation aux projets")).toBeInTheDocument();
    expect(
      screen.getByText("Associez des articles et enregistrez leurs mouvements sur un projet ou un travail."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/calcul des coûts exact/i)).toBeNull();
  });
});

describe("landing page claims (Spanish)", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("does not promise import tools in the spreadsheet FAQ", async () => {
    await i18n.changeLanguage("es");
    renderLanding();

    expect(screen.getByText("¿Puedo migrar desde mi hoja de cálculo actual?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Todavía no está integrado. Puede agregar sus artículos, proveedores y ubicaciones desde las pantallas de inventario y, a partir de ahí, comenzar a registrar los movimientos.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/herramientas de importación/i)).toBeNull();
  });

  it("describes project allocation without promising costing", async () => {
    await i18n.changeLanguage("es");
    renderLanding();

    expect(screen.getByText("Asignación a proyectos")).toBeInTheDocument();
    expect(screen.getByText("Asigne artículos y registre movimientos en un proyecto o trabajo.")).toBeInTheDocument();
    expect(screen.queryByText(/costos exactos/i)).toBeNull();
  });
});
