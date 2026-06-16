import { useEffect, useState, createContext, useContext, ReactNode } from "react";
import api from "@/lib/api";

export type AuthUser = {
  id: string;
  email: string;
  role: "admin" | "user";
  name?: string;
  avatarUrl?: string;
  onboardingCompleted?: boolean;
};

type Ctx = {
  user: AuthUser | null;
  loading: boolean;
  token: string | null;
  gateStage: 1 | 2 | 3 | 4; // 1 = Gate 1, 2 = Gate 2, 3 = Gate 3, 4 = Authenticated
  isPendingApproval: boolean;
  isBlocked: boolean;
  setToken: (token: string | null) => void;
  setPendingApproval: (pending: boolean) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<Ctx>({
  user: null,
  loading: true,
  token: null,
  gateStage: 1,
  isPendingApproval: false,
  isBlocked: false,
  setToken: () => {},
  setPendingApproval: () => {},
  logout: () => {},
  refreshProfile: async () => {},
});

function parseJwt(token: string) {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      window.atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch (e) {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [gateStage, setGateStage] = useState<1 | 2 | 3 | 4>(1);
  const [isPendingApproval, setIsPendingApproval] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  const setToken = (newToken: string | null) => {
    if (newToken) {
      sessionStorage.setItem("edith_token", newToken);
    } else {
      sessionStorage.removeItem("edith_token");
    }
    setTokenState(newToken);
    evaluateToken(newToken);
  };

  const evaluateToken = (tok: string | null) => {
    if (!tok) {
      setGateStage(1);
      setUser(null);
      return;
    }
    const decoded = parseJwt(tok);
    if (!decoded) {
      setGateStage(1);
      setUser(null);
      return;
    }

    if (decoded.gate1 && !decoded.gate2) {
      setGateStage(2);
      setUser(null);
    } else if (decoded.gate2 && !decoded.userId) {
      setGateStage(3);
      setUser(null);
    } else if (decoded.userId) {
      setGateStage(4);
      setUser({
        id: decoded.userId,
        email: decoded.email,
        role: decoded.role,
      });
    } else {
      setGateStage(1);
      setUser(null);
    }
  };

  const logout = () => {
    setToken(null);
    setIsPendingApproval(false);
    setIsBlocked(false);
    setGateStage(1);
  };

  const refreshProfile = async () => {
    const currentToken = sessionStorage.getItem("edith_token");
    if (!currentToken) {
      setLoading(false);
      return;
    }
    const decoded = parseJwt(currentToken);
    if (decoded && decoded.userId) {
      try {
        const res = await api.auth.profile() as any;
        if (res?.data) {
          const profileUser = res.data;
          setUser({
            id: profileUser.id,
            email: profileUser.email,
            role: profileUser.role,
            name: profileUser.name || profileUser.profile?.name,
            avatarUrl: profileUser.avatarUrl || profileUser.profile?.avatar,
            onboardingCompleted: profileUser.onboardingCompleted,
          });
          if (profileUser.status === "blocked") {
            setIsBlocked(true);
          } else if (profileUser.status === "pending") {
            setIsPendingApproval(true);
          }
        }
      } catch (err: any) {
        console.error("Failed to load user profile:", err);
        if (err?.message?.includes("blocked") || err?.message?.includes("BLOCKED")) {
          setIsBlocked(true);
        } else if (err?.message?.includes("pending") || err?.message?.includes("PENDING_APPROVAL")) {
          setIsPendingApproval(true);
        } else {
          // If token expired or other error, logout
          logout();
        }
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    const savedToken = sessionStorage.getItem("edith_token");
    setTokenState(savedToken);
    evaluateToken(savedToken);
    
    if (savedToken) {
      refreshProfile();
    } else {
      setLoading(false);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        token,
        gateStage,
        isPendingApproval,
        isBlocked,
        setToken,
        setPendingApproval: setIsPendingApproval,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);