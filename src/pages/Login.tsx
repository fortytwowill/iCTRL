import { useState, useEffect, useCallback, useMemo } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Package, Loader2, ArrowLeft, ShieldAlert, Timer, KeyRound, CheckCircle2, Check, X, PartyPopper } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";