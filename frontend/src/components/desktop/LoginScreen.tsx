import { type UserProfile, useSessionStore } from "../../stores/useSessionStore";
import { XpIcon, type XpIconName } from "./XpIcons";
import "./LoginScreen.css";

const INITIAL_USERS: (UserProfile & { iconName: XpIconName })[] = [
  {
    id: "1",
    name: "teste",
    avatar: "avatar-player",
    iconName: "avatar-player",
    role: "player",
    isNpc: false,
  },
  {
    id: "2",
    name: "fntsma",
    avatar: "avatar-master",
    iconName: "avatar-master",
    role: "master",
    isNpc: false,
  },
];

export function LoginScreen() {
  const login = useSessionStore((state) => state.login);

  return (
    <div className="xp-login-screen">
      <div className="xp-login-container">
        <div className="xp-login-left">
          <div className="xp-brand-badge">
            <XpIcon name="xp-flag" size={38} />
          </div>
          <h1 className="xp-logo-title">
            Microsoft <span>Windows</span> <sup>XP</sup>
          </h1>
          <p className="xp-welcome-subtitle">
            Para começar, clique no seu nome de usuário
          </p>
        </div>

        <div className="xp-login-divider" />

        <div className="xp-login-right">
          {INITIAL_USERS.map((user) => (
            <button
              key={user.id}
              className="xp-user-card"
              onClick={() => login(user)}
            >
              <div className="xp-user-avatar">
                <XpIcon name={user.iconName} size={48} />
              </div>
              <div className="xp-user-info">
                <span className="xp-user-name">{user.name}</span>
                <span className="xp-user-role">
                  {user.role === "master" ? "Administrador do Sistema" : "Conta de Usuário"}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
