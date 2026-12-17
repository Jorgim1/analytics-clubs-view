import { NextResponse, type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const { response, supabase, user } = await updateSession(request);
  const { pathname } = request.nextUrl;

  // -------------------- Area do admin --------------------
  const isAdminLogin = pathname === "/admin/login";
  const isAdminArea = pathname.startsWith("/admin") && !isAdminLogin;

  if (isAdminArea) {
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    const { data: ehAdmin } = await supabase.rpc("is_admin");
    if (!ehAdmin) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/login";
      url.search = "?erro=acesso";
      return NextResponse.redirect(url);
    }
  }

  if (isAdminLogin && user) {
    const { data: ehAdmin } = await supabase.rpc("is_admin");
    if (ehAdmin) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  // -------------------- Area do dono --------------------
  const isClubLogin = pathname === "/club/login";
  const isClubArea = pathname.startsWith("/club") && !isClubLogin;

  if (isClubArea) {
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = "/club/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    const { data: papel } = await supabase.rpc("papel_do_usuario");
    if (papel !== "dono") {
      const url = request.nextUrl.clone();
      url.pathname = "/club/login";
      url.search = "?erro=acesso";
      return NextResponse.redirect(url);
    }
  }

  if (isClubLogin && user) {
    const { data: papel } = await supabase.rpc("papel_do_usuario");
    if (papel === "dono") {
      const url = request.nextUrl.clone();
      url.pathname = "/club";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/club/:path*"],
};
