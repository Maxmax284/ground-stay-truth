import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "@/lib/router-compat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useProfile } from "@/hooks/useProfile";
import { useAuth } from "@/hooks/useAuth";
import { StaffLanguagePicker } from "@/components/staff/StaffLanguagePicker";
import { useTutorial } from "@/hooks/useTutorial";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Trash2, RotateCcw, Download, Loader2, Phone } from "lucide-react";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "th", label: "ภาษาไทย" },
  { code: "de", label: "Deutsch" },
  { code: "fr", label: "Français" },
  { code: "ru", label: "Русский" },
  { code: "zh", label: "中文" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "es", label: "Español" },
];

export default function ProfileEditor() {
  const { t } = useTranslation();
  const { user, signOut, role } = useAuth();
  const navigate = useNavigate();
  const { profile, updateProfile } = useProfile();
  const { resetTutorial, isResetting } = useTutorial();
  const [fullName, setFullName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [lineId, setLineId] = useState<string | null>(null);
  const [preferredLang, setPreferredLang] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const currentName = fullName ?? profile.data?.full_name ?? "";
  const currentPhone = phone ?? profile.data?.phone ?? "";
  const currentWhatsapp = whatsapp ?? profile.data?.whatsapp ?? "";
  const currentLineId = lineId ?? profile.data?.line_id ?? "";
  const currentLang = preferredLang ?? profile.data?.preferred_language ?? "en";

  const handleSave = () => {
    updateProfile.mutate({ full_name: currentName, phone: currentPhone, whatsapp: currentWhatsapp || null, line_id: currentLineId || null, preferred_language: currentLang });
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
        }
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to delete account");
      }

      await signOut();
      navigate("/auth");
      toast.success(t("profile.accountDeleted"));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  if (profile.isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("profile.myProfile")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Staff read the desk in English or Thai — their own choice, per person. */}
      {role && role !== "guest" && <StaffLanguagePicker />}

      {/* Your own mobile: recognised as staff in guest conversations. */}
      {role && role !== "guest" && (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Phone className="h-4 w-4 text-primary" />
              Your staff mobile / WhatsApp
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>
              Fill in your <span className="text-foreground font-medium">Phone</span> or{" "}
              <span className="text-foreground font-medium">WhatsApp</span> below (with country
              code, like +66 81 234 5678). Anything you send a guest from that number shows up in
              their conversation marked <span className="text-foreground font-medium">Staff</span>,
              with your name — not as an unknown guest.
            </p>
            {(role === "admin" || role === "manager") && (
              <p className="text-foreground">
                Shared camp lines — front desk, duty manager, driver dispatch — belong in{" "}
                <span className="font-medium">Settings → Staff Phones</span>, where you can add
                several numbers. Duplicates are blocked there.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("profile.myProfile")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">{t("profile.email")}</Label>
            <Input id="email" value={user?.email ?? ""} disabled className="bg-muted" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fullName">{t("profile.fullName")}</Label>
            <Input id="fullName" value={currentName} onChange={(e) => setFullName(e.target.value)} placeholder={t("profile.yourName")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">{t("profile.phone")}</Label>
            <Input id="phone" value={currentPhone} onChange={(e) => setPhone(e.target.value)} placeholder={t("profile.phonePlaceholder")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="whatsapp">{t("profile.whatsapp")}</Label>
            <Input id="whatsapp" value={currentWhatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder={t("profile.whatsappPlaceholder")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lineId">{t("profile.lineId")}</Label>
            <Input id="lineId" value={currentLineId} onChange={(e) => setLineId(e.target.value)} placeholder={t("profile.lineIdPlaceholder")} />
          </div>
          <div className="space-y-2">
            <Label>{t("profile.preferredLanguage")}</Label>
            <Select value={currentLang} onValueChange={setPreferredLang}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((l) => (
                  <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleSave} disabled={updateProfile.isPending}>
            {updateProfile.isPending ? t("common.saving") : t("profile.saveChanges")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("tutorial.resetTutorial")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">{t("tutorial.resetTutorialDesc")}</p>
          <Button variant="outline" size="sm" onClick={() => { resetTutorial(); toast.success(t("tutorial.tutorialReset")); }} disabled={isResetting}>
            <RotateCcw className="h-4 w-4 mr-1.5" />
            {t("tutorial.resetTutorial")}
          </Button>
        </CardContent>
      </Card>



      {/* Consent Management */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("profile.consentManagement", "Consent Management")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {t("profile.consentDesc", "You consented to our Privacy Policy and Terms of Service when you created your account. You may withdraw consent at any time — note that this will delete your account and all associated data.")}
          </p>
          <div className="flex items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1 text-primary">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              {t("legal.privacyPolicy")}
            </span>
            <span className="text-muted-foreground">•</span>
            <span className="inline-flex items-center gap-1 text-primary">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              {t("legal.termsOfService")}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("profile.withdrawConsentNote", "To withdraw consent, use the 'Delete Account' option below. This permanently removes all your data.")}
          </p>
        </CardContent>
      </Card>

      {/* F-04: Data Export / Portability */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Your Data</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Download a complete copy of all personal data we hold about you, in machine-readable JSON format (GDPR Article 20).
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                const { data: { session } } = await supabase.auth.getSession();
                if (!session) throw new Error("Not authenticated");
                const resp = await fetch(
                  `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/export-user-data`,
                  {
                    method: "POST",
                    headers: {
                      Authorization: `Bearer ${session.access_token}`,
                      "Content-Type": "application/json",
                      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
                    },
                  }
                );
                if (!resp.ok) throw new Error("Export failed");
                const blob = await resp.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `lmt-campstay-data-export-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                toast.success("Data export downloaded");
              } catch (err: any) {
                toast.error(err.message || "Export failed");
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Download className="h-4 w-4 mr-1.5" />}
            {exporting ? "Exporting..." : "Download My Data"}
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-lg text-destructive">{t("profile.dangerZone")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">{t("profile.deleteAccountDesc")}</p>
          <p className="text-sm text-muted-foreground">
            {t("legal.reviewOur")}{" "}
            <a href="/legal#privacy" className="font-medium text-primary hover:underline">{t("legal.privacyPolicy")}</a>
            {" "}{t("legal.forDataDetails")}
          </p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" size="sm">
                <Trash2 className="h-4 w-4 mr-1.5" />
                {t("profile.deleteAccount")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("profile.deleteAccountConfirmTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("profile.deleteAccountConfirmDesc")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDeleteAccount}
                  disabled={deleting}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {deleting ? t("common.pleaseWait") : t("profile.deleteAccountConfirm")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>
    </div>
  );
}
