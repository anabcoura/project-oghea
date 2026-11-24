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
      return <img src="/xp/icons/windows.png" alt="Windows XP" style={imgStyle} />;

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
          alt="Zakaria Bank"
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
