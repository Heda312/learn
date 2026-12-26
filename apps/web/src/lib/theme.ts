export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "learnforge:theme";

export function resolveInitialTheme(
  storedValue: string | null | undefined,
  prefersDark: boolean,
): ThemeMode {
  if (storedValue === "light" || storedValue === "dark") {
    return storedValue;
  }
  return prefersDark ? "dark" : "light";
}

export interface MermaidThemePalette {
  background: string;
  primaryColor: string;
  primaryTextColor: string;
  primaryBorderColor: string;
  secondaryColor: string;
  secondaryTextColor: string;
  secondaryBorderColor: string;
  tertiaryColor: string;
  tertiaryTextColor: string;
  tertiaryBorderColor: string;
  lineColor: string;
  textColor: string;
  nodeBkg: string;
  nodeBorder: string;
  clusterBkg: string;
  clusterBorder: string;
  edgeLabelBackground: string;
  actorBkg: string;
  actorBorder: string;
  actorTextColor: string;
  signalColor: string;
  signalTextColor: string;
}

export function getMermaidThemeVariables(
  theme: ThemeMode,
): MermaidThemePalette {
  if (theme === "dark") {
    return {
      background: "#1B140F",
      primaryColor: "#2F241C",
      primaryTextColor: "#F4EFE6",
      primaryBorderColor: "#43B869",
      secondaryColor: "#261D16",
      secondaryTextColor: "#F4EFE6",
      secondaryBorderColor: "#5A96FA",
      tertiaryColor: "#34281F",
      tertiaryTextColor: "#F4EFE6",
      tertiaryBorderColor: "#F5A623",
      lineColor: "#C5B6A3",
      textColor: "#F4EFE6",
      nodeBkg: "#261D16",
      nodeBorder: "#4D3C2F",
      clusterBkg: "#201812",
      clusterBorder: "#4D3C2F",
      edgeLabelBackground: "#261D16",
      actorBkg: "#261D16",
      actorBorder: "#43B869",
      actorTextColor: "#F4EFE6",
      signalColor: "#C5B6A3",
      signalTextColor: "#F4EFE6",
    };
  }

  return {
    background: "#FFFDF9",
    primaryColor: "#E4F7EC",
    primaryTextColor: "#4A3728",
    primaryBorderColor: "#43B869",
    secondaryColor: "#E8F1FE",
    secondaryTextColor: "#4A3728",
    secondaryBorderColor: "#4D8BF5",
    tertiaryColor: "#FEF4E2",
    tertiaryTextColor: "#4A3728",
    tertiaryBorderColor: "#F5A623",
    lineColor: "#7A6756",
    textColor: "#4A3728",
    nodeBkg: "#FFFDF9",
    nodeBorder: "#D8CEBC",
    clusterBkg: "#F9F5ED",
    clusterBorder: "#D8CEBC",
    edgeLabelBackground: "#FFFDF9",
    actorBkg: "#FFFDF9",
    actorBorder: "#43B869",
    actorTextColor: "#4A3728",
    signalColor: "#7A6756",
    signalTextColor: "#4A3728",
  };
}

export interface SkillMapThemePalette {
  gridDotColor: string;
  completedEdgeStroke: string;
  pendingEdgeStroke: string;
}

export function getSkillMapThemePalette(
  theme: ThemeMode,
): SkillMapThemePalette {
  if (theme === "dark") {
    return {
      gridDotColor: "#3D2F24",
      completedEdgeStroke: "#69E0A3",
      pendingEdgeStroke: "#5E4B3C",
    };
  }
  return {
    gridDotColor: "#D8CEBC",
    completedEdgeStroke: "#43B869",
    pendingEdgeStroke: "#B8AA95",
  };
}
