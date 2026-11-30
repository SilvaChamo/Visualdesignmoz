import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { applySharedAuthCookieOptions } from "@/lib/panel-origin";
import { faltaCodigoDoisPassos, respostaFaltaCodigo } from "@/lib/mfa-sessao";
import { COOKIE_APP, ROTAS_DA_APP } from "@/lib/vhostmail/app-rotas";

/** `responder`: a resposta a devolver com os cookies da sessão renovada (por omissão, seguir para a rota pedida; o
 *  painel VisualHost usa uma reescrita). Recebe os cabeçalhos do pedido já com os cookies novos. */
export const updateSession = async (
    request: NextRequest,
    responder: (headers: Headers) => NextResponse = (headers) => NextResponse.next({ request: { headers } }),
) => {
    let response = responder(request.headers);

    const hostname = request.headers.get("host") ?? undefined;

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value, options }) =>
                        request.cookies.set(name, value)
                    );
                    response = responder(request.headers);
                    cookiesToSet.forEach(({ name, value, options }) =>
                        response.cookies.set(
                            name,
                            value,
                            applySharedAuthCookieOptions(options, hostname),
                        )
                    );
                },
            },
        }
    );

    // This will refresh the session if it's expired
    try {
        const { data: { user } } = await supabase.auth.getUser();
        // 2 passos ligados e a sessão ainda só com a palavra-passe: as rotas /api do painel respondem 428 (as páginas
        // abrem e o painel mostra o ecrã do código)
        // Excepção: o código de recuperação (/api/vhost/doisp/recuperar), que é como se entra sem a aplicação; e os pedidos da
        // aplicação VhostMail com a sessão dela, que as próprias rotas confirmam (um código por escrever no painel não a desliga).
        const daApp = request.nextUrl.pathname === "/api/vhost/vhostmail/app" || (request.cookies.has(COOKIE_APP) && ROTAS_DA_APP.test(request.nextUrl.pathname));
        if (user && !daApp && request.nextUrl.pathname.startsWith("/api/") && request.nextUrl.pathname !== "/api/vhost/doisp/recuperar" && (await faltaCodigoDoisPassos(supabase, user))) {
            const barrada = respostaFaltaCodigo();
            response.cookies.getAll().forEach((c) => barrada.cookies.set(c));
            return barrada;
        }
    } catch (error) {
        // Refresh token inválido/revogado (ex.: cookie antigo de uma sessão já
        // encerrada no servidor) fazia isto rebentar sem apanhar — como o
        // middleware corre em TODOS os pedidos, qualquer visitante com um
        // cookie de sessão desactualizado ficava com "Internal Server Error"
        // em todo o site. Tratar como sem sessão e deixar as páginas/rotas
        // tratarem o utilizador como visitante, tal como já fazem quando não
        // há cookie nenhum.
        console.error("[middleware] auth.getUser falhou:", error);
    }

    return response;
};
