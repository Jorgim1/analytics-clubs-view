"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function LogoutButton({
  redirectTo = "/admin/login",
}: {
  redirectTo?: string;
}) {
  const router = useRouter();
  async function sair() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push(redirectTo);
    router.refresh();
  }
  return (
    <Button variant="secondary" onClick={sair}>
      Sair
    </Button>
  );
}
