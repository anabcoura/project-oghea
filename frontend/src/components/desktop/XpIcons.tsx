import React from "react";

export type XpIconName =
  | "ie6"
  | "aol"
  | "bank"
  | "master"
  | "xp-flag"
  | "network-tray"
  | "sound-tray"
  | "logoff-key"
  | "shutdown-btn"
  | "avatar-player"
  | "avatar-master"
  | "avatar-detective"
  | "avatar-npc"
  | "status-online"
  | "status-offline";

interface XpIconProps {
  name: XpIconName;
  size?: number;
}

function OgosFlagSvg({ size }: { size: number }): React.ReactElement {
  const uid = React.useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={Math.round(size * 0.82)}
      viewBox="-4 8 96 76"
      aria-label="OgOS XP"
      style={{ display: "block", filter: "drop-shadow(1px 2px 3px rgba(0, 0, 0, 0.35))" }}
    >
      <defs>
        <linearGradient id={`ogf-r-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7a45" />
          <stop offset="100%" stopColor="#e2380f" />
        </linearGradient>
        <linearGradient id={`ogf-g-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a6dc2e" />
          <stop offset="100%" stopColor="#5f9c00" />
        </linearGradient>
        <linearGradient id={`ogf-b-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4cc0ff" />
          <stop offset="100%" stopColor="#0074cc" />
        </linearGradient>
        <linearGradient id={`ogf-y-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffd94d" />
          <stop offset="100%" stopColor="#f0a000" />
        </linearGradient>
      </defs>
      <path d="M6 20 C18 12 32 12 44 18 L40 44 C28 38 14 38 2 46 Z" fill={`url(#ogf-r-${uid})`} />
      <path d="M48 20 C60 26 74 26 88 18 L84 44 C70 52 56 52 44 46 Z" fill={`url(#ogf-g-${uid})`} />
      <path d="M2 50 C14 42 28 42 40 48 L36 74 C24 68 10 68 -2 76 Z" fill={`url(#ogf-b-${uid})`} />
      <path d="M44 50 C56 56 70 56 84 48 L80 74 C66 82 52 82 40 76 Z" fill={`url(#ogf-y-${uid})`} />
    </svg>
  );
}

export function XpIcon({ name, size = 32 }: XpIconProps): React.ReactElement {
  const isSmall = size <= 18;

  const imgStyle: React.CSSProperties = {
    width: size,
    height: size,
    objectFit: "contain",
    display: "block",
    imageRendering: "auto",
  };

  switch (name) {
    case "xp-flag":
      return <OgosFlagSvg size={size} />;

    case "ie6":
      return (
        <img
          src={isSmall ? "/xp/icons/ie-paper.png" : "/xp/icons/ie.png"}
          alt="Internet Explorer"
          style={imgStyle}
        />
      );

    case "aol":
      return (
        <img
          src="/xp/icons/aim-icon.svg"
          alt="AOL Instant Messenger"
          style={imgStyle}
        />
      );

    case "bank":
      return (
        <img
          src={isSmall ? "/xp/icons/74(16x16).png" : "/xp/icons/74(32x32).png"}
          alt="Oghea Bank"
          style={imgStyle}
        />
      );

    case "master":
      return (
        <img
          src={isSmall ? "/xp/icons/300(16x16).png" : "/xp/icons/300(32x32).png"}
          alt="Painel de Controle"
          style={imgStyle}
        />
      );

    case "network-tray":
      return <img src="/xp/icons/309(16x16).png" alt="Rede Local" style={imgStyle} />;

    case "sound-tray":
      return <img src="/xp/icons/690(16x16).png" alt="Volume" style={imgStyle} />;

    case "logoff-key":
      return <img src="/xp/icons/546(32x32).png" alt="Fazer Logoff" style={imgStyle} />;

    case "shutdown-btn":
      return <img src="/xp/icons/310(32x32).png" alt="Desligar" style={imgStyle} />;

    case "avatar-player":
      return (
        <img
          src="/xp/avatars/chess.png"
          alt="Avatar Jogador"
          style={{ ...imgStyle, objectFit: "cover" }}
        />
      );

    case "avatar-master":
      return (
        <img
          src="/xp/icons/676(32x32).png"
          alt="Avatar Mestre"
          style={{ ...imgStyle, padding: 4, background: "#d6e4f8" }}
        />
      );

    case "avatar-detective":
      return (
        <img
          src="/xp/icons/299(32x32).png"
          alt="Detetive"
          style={{ ...imgStyle, padding: 4, background: "#e3e8f0" }}
        />
      );

    case "avatar-npc":
      return (
        <img
          src="/xp/icons/aim.svg"
          alt="Contato"
          style={{ ...imgStyle, padding: 4, background: "#eef3fb" }}
        />
      );

    case "status-online":
      return <img src="/xp/icons/aim.svg" alt="Online" style={{ width: 14, height: 14 }} />;

    case "status-offline":
      return (
        <img
          src="/xp/icons/aim.svg"
          alt="Offline"
          style={{ width: 14, height: 14, filter: "grayscale(100%) opacity(0.55)" }}
        />
      );
  }
}
