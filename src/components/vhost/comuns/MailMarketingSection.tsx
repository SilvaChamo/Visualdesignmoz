'use client';

import React, { useState, useEffect, useRef } from 'react';
import { guardarNaMemoria, naMemoria } from '@/components/vhost/carga';
import { useVH } from '@/components/vhost/context';
import { DataTable } from '@/components/vhost/paginas/componentes';
import { createPortal } from 'react-dom';
import { Plus, Trash2, RefreshCw, Send, Newspaper, File as FileIcon, LayoutTemplate, History as HistoryIcon, Pencil, BarChart3, Check, AlertTriangle, Mail, Upload, MailCheck, MessageSquare } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { useAdminSectionChrome } from '@/components/vhost/comuns/AdminSectionChrome';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RichTextEditor } from "@/components/RichTextEditor";
import { MultiFileUpload } from "@/components/vhost/comuns/MultiFileUpload";
import { SenderEmailSelector } from "@/components/vhost/comuns/SenderEmailSelector";
import { EmailTemplates } from "@/components/vhost/comuns/EmailTemplates";
import { fetchCompanyLogoUrl } from "@/components/vhost/comuns/CompanyLogoUpload";
import { toast, Toaster } from "sonner";
import directAdminAPI from '@/lib/directadmin-hosting-api';
import { adminListarSubscritores as listarSubscritores, adminAdicionarSubscritor as adicionarSubscritor, adminAtualizarSubscritor as atualizarSubscritor, adminRemoverSubscritor as removerSubscritor, adminListarListas as listarListas, adminCriarLista as criarLista, adminRemoverLista as removerLista, adminListarCampanhas as listarCampanhas, adminRemoverCampanha as removerCampanha, adminAtribuirLista as atribuirLista } from '@/app/actions/mailmarketing';
import { Spinner } from '@/components/ui/spinner';
import type { Linha, Resposta } from '@/lib/mailmarketing-relatorio';

const CORES_PALETA = [
  '#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#d9d9d9', '#ffffff',
  '#ff0000', '#ff4500', '#ff9900', '#ffff00', '#00ff00', '#00ffff', '#4a86e8', '#0000ff',
  '#9900ff', '#ff00ff', '#e6b8a2', '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3',
  '#9900ff', '#ff00ff', '#e6b8a2', '#f4cccc', '#fce5cd', '#fff2cc', '#d9d9d3', '#d0e0e3',
  '#c9daf8', '#cfe2f3', '#d9d2e9', '#ead1dc', '#cc0000', '#e69138', '#f1c232', '#6aa84f',
  '#45818e', '#3c78d8', '#3d85c6', '#674ea7', '#a64d79', '#85200c', '#783f04', '#7f6000',
];

const RECIPIENT_GROUPS = [
  "Contactos"
];

// Os separadores (Compor/Contactos/Histórico) ficam dentro de wrappers com
// `relative z-10` para o efeito de mostrar/esconder — isso cria um stacking
// context próprio, e um popup "fixed" lá dentro fica preso a competir com o
// z-50 da AdminSidebar só dentro desse contexto (nunca ganha, por mais alto
// que seja o seu próprio z-index). Renderizar via portal directamente no
// body escapa a esse contexto e garante que o fundo escuro cobre a página
// toda, incluindo a barra lateral.
// O que já foi lido fica na memória do painel: aparece logo ao abrir a página ou o separador e actualiza-se por
// trás, sem blocos vazios (Silva, 01/12/2026).
function useGuardado<T>(chave: string) {
  const [lido, setLido] = useState<{ chave: string, valor: T } | null>(null);
  const valor: T | null = (lido?.chave === chave ? lido.valor : naMemoria<T>(chave)) ?? null;
  const gravar = (v: T) => { guardarNaMemoria(chave, v); setLido({ chave, valor: v }); };
  return [valor, gravar] as const;
}

function ModalPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(<div data-vh-portal className="mm-janela">{children}</div>, document.body);
}

// Popup partilhado de Adicionar/Editar Contacto — usado quer na página de
// Contactos quer no botão "+" de cada lista no Editor de Mensagem, para que
// haja um único popup em vez de duplicar o formulário em dois sítios.
function getContactLists(sub: any): string[] {
  const lists = sub?.metadata?.lists;
  if (Array.isArray(lists) && lists.length) return lists;
  if (sub?.metadata?.list) return [sub.metadata.list];
  return ['Contactos'];
}

function ContactFormModal({
  open,
  onClose,
  editingSub,
  selectedSite,
  listas,
  defaultList,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editingSub?: any;
  selectedSite: string;
  listas: string[];
  defaultList?: string;
  onSaved: (row: any, lists: string[]) => void;
}) {
  const [newEmail, setNewEmail] = useState('');
  const [selectedLists, setSelectedLists] = useState<string[]>(['Contactos']);

  useEffect(() => {
    if (!open) return;
    setNewEmail(editingSub?.email || '');
    setSelectedLists(editingSub ? getContactLists(editingSub) : [defaultList || 'Contactos']);
  }, [open, editingSub, defaultList]);

  if (!open) return null;

  const toggleList = (list: string) => {
    setSelectedLists(prev => prev.includes(list) ? prev.filter(l => l !== list) : [...prev, list]);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail || selectedLists.length === 0) return;
    try {
      const payload = { email: newEmail, domain: selectedSite, lists: selectedLists };
      const row = editingSub
        ? await atualizarSubscritor(editingSub.id, payload)
        : (await adicionarSubscritor(payload))?.data;

      if (row) {
        toast.success("Email guardado!");
        onSaved(row, selectedLists);
        onClose();
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao guardar");
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-slate-900/20 dark:bg-black/60 z-[100] flex items-center justify-center p-4">
        <div className="bg-white dark:bg-zinc-900 rounded-md w-full max-w-md shadow-2xl p-6">
          <h3 className="text-lg font-black mb-5 text-gray-900 dark:text-white">{editingSub ? 'Editar' : 'Novo'} Email</h3>
          <form onSubmit={handleAdd} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-gray-600 dark:text-zinc-400 mb-1 block">Email *</label>
              <Input value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="exemplo@email.com" required className="rounded-md border-gray-200 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white focus-visible:ring-1 focus-visible:ring-gray-300" />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-600 dark:text-zinc-400 mb-1 block">Listas * <span className="font-normal normal-case text-gray-400 dark:text-zinc-500">(pode escolher mais que uma)</span></label>
              <div className="space-y-1.5 max-h-40 overflow-y-auto border border-gray-200 dark:border-zinc-700 rounded-md p-2">
                {listas.map(l => (
                  <label key={l} className="flex items-center gap-2 text-sm text-gray-700 dark:text-zinc-300 px-1 py-1 rounded hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                    <Checkbox checked={selectedLists.includes(l)} onCheckedChange={() => toggleList(l)} />
                    {l}
                  </label>
                ))}
              </div>
              {selectedLists.length === 0 && <p className="text-[10px] text-red-500 mt-1">Escolhe pelo menos uma lista.</p>}
            </div>
            <div className="flex gap-3 pt-2">
              <Button type="button" onClick={onClose} className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-300 rounded-md">Cancelar</Button>
              <Button type="submit" disabled={selectedLists.length === 0} className="flex-1 bg-black hover:bg-red-600 text-white rounded-md disabled:opacity-50">Guardar</Button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}

export function MailMarketingSection({
  sites,
  currentUserEmail,
  activeTab: externalActiveTab,
  onTabChange,
  isAdminAccount = true
}: {
  sites: any[],
  currentUserEmail?: string,
  activeTab?: string,
  onTabChange?: (tab: any) => void,
  /** false para revendedor: mostra o campo de logótipo próprio em vez do logo fixo da VisualDesign nos templates. */
  isAdminAccount?: boolean
}) {
  const [internalActiveTab, setInternalActiveTab] = useState('comp');
  const activeTab = externalActiveTab || internalActiveTab;
  const setActiveTab = onTabChange || setInternalActiveTab;

  const [searchTerm, setSearchTerm] = useState('');

  // Filtrar domínios reais
  const pureSites = sites.filter(s => !s.domain.toLowerCase().startsWith('mail.'));

  // 🎯 Detecção Inteligente: Site → Domínio do Email → Hostname
  const getDefaultDomain = () => {
    if (pureSites.length > 0) return pureSites[0].domain;
    if (currentUserEmail && currentUserEmail.includes('@')) {
      const emailDomain = currentUserEmail.split('@')[1];
      if (emailDomain && emailDomain !== 'localhost' && !emailDomain.startsWith('127.')) {
        return emailDomain;
      }
    }
    if (typeof window !== 'undefined') {
      const host = window.location.hostname.replace('client.', '').replace('portal.', '');
      if (host && host !== 'localhost' && !host.startsWith('127.')) return host;
    }
    return '';
  };

  const [selectedSite, setSelectedSite] = useState(getDefaultDomain());
  const [campaignToResend, setCampaignToResend] = useState<any>(null);
  const [listasLidas, gravarListas] = useGuardado<string[]>(`mm:listas:${currentUserEmail || ''}|${selectedSite}`);
  const listas = listasLidas ?? ["Contactos"];
  const setListas: React.Dispatch<React.SetStateAction<string[]>> = (v) => gravarListas(typeof v === 'function' ? v(listas) : v);

  useEffect(() => {
    if (!selectedSite) {
      const defaultDomain = getDefaultDomain();
      if (defaultDomain) {
        setSelectedSite(defaultDomain);
      }
    }
  }, [selectedSite, pureSites, currentUserEmail]);

  // As listas são um registo próprio (mailmarketing_lists), não algo inferido só
  // dos emails já guardados — por isso vêm sempre do servidor por domínio, em vez
  // de acumular localmente (o que fazia uma lista nova desaparecer ao recarregar,
  // e misturava listas de domínios diferentes ao trocar de site).
  useEffect(() => {
    if (!selectedSite) return;
    let cancelled = false;
    listarListas(selectedSite).then(names => { if (!cancelled) setListas(names); });
    return () => { cancelled = true; };
  }, [selectedSite]);

  return (
    <div className="space-y-5 h-full overflow-auto">
      {/* os avisos (guardado, erro) só aparecem se houver quem os mostre: o painel não tem */}
      <Toaster position="top-center" richColors />
      <div className="relative min-h-full">
        <div className={`transition-all duration-300 ${activeTab === 'comp' ? 'block opacity-100 relative z-10' : 'hidden opacity-0 absolute inset-0 z-0 pointer-events-none'}`}>
          <MailMarketingComposer selectedSite={selectedSite} setSelectedSite={setSelectedSite} sites={pureSites} onGoToHistory={() => setActiveTab('camp')} currentUserEmail={currentUserEmail} listas={listas} setListas={setListas} campaignToResend={campaignToResend} setCampaignToResend={setCampaignToResend} isAdminAccount={isAdminAccount} />
        </div>
        <div className={`transition-all duration-300 ${activeTab === 'subs' ? 'block opacity-100 relative z-10' : 'hidden opacity-0 absolute inset-0 z-0 pointer-events-none'}`}>
          <MailMarketingContacts currentUserEmail={currentUserEmail} selectedSite={selectedSite} setSelectedSite={setSelectedSite} sites={pureSites} listas={listas} setListas={setListas} searchTerm={searchTerm} setSearchTerm={setSearchTerm} isActive={activeTab === 'subs'} />
        </div>
        <div className={`transition-all duration-300 ${activeTab === 'camp' ? 'block opacity-100 relative z-10' : 'hidden opacity-0 absolute inset-0 z-0 pointer-events-none'}`}>
          <MailMarketingCampaigns selectedSite={selectedSite} currentUserEmail={currentUserEmail} onResend={(camp: any) => { setCampaignToResend(camp); setActiveTab('comp'); }} isActive={activeTab === 'camp'} />
        </div>
      </div>
    </div>
  )
}

function MailMarketingComposer({ selectedSite, setSelectedSite, sites, onGoToHistory, currentUserEmail, listas, setListas, campaignToResend, setCampaignToResend, isAdminAccount = true }: { selectedSite: string, setSelectedSite: (s: string) => void, sites: any[], onGoToHistory: () => void, currentUserEmail?: string, listas: string[], setListas: (l: string[]) => void, campaignToResend?: any, setCampaignToResend?: (c: any) => void, isAdminAccount?: boolean }) {
  const { user } = useAuth();
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [selectedPlans, setSelectedPlans] = useState<string[]>(["Contactos"]);
  const [senderEmail, setSenderEmail] = useState(() => naMemoria<string[]>(`mm:emails:${currentUserEmail || ''}|${selectedSite}`)?.[0] || currentUserEmail || "");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    fetchCompanyLogoUrl().then(setCompanyLogoUrl);
  }, []);
  const [showNewListPopup, setShowNewListPopup] = useState(false);
  const [newListTitle, setNewListTitle] = useState("");
  const [addContactList, setAddContactList] = useState<string | null>(null);
  // a lista aparece logo e grava-se por trás: o pedido espera pelos outros e, sem sinal, parecia não funcionar
  const criarNovaLista = async (e: React.FormEvent) => {
    e.preventDefault();
    const nome = newListTitle.trim();
    if (!nome) return;
    const antes = listas;
    setListas([...new Set([...antes, nome])]);
    setShowNewListPopup(false);
    setNewListTitle("");
    try {
      setListas(await criarLista(selectedSite, nome));
    } catch (error: any) {
      setListas(antes);
      setNewListTitle(nome);
      setShowNewListPopup(true);
      toast.error(error.message || "Erro ao criar lista");
    }
  };
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [showValidationError, setShowValidationError] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [showReputationInfo, setShowReputationInfo] = useState(false);
  
  const [domainReputation, setDomainReputation] = useGuardado<any>(`mm:limite:${currentUserEmail || ''}|${selectedSite}`);
  const [loadingReputation, setLoadingReputation] = useState(false);
  const [emailsLidos, setDomainEmails] = useGuardado<string[]>(`mm:emails:${currentUserEmail || ''}|${selectedSite}`);
  const domainEmails = emailsLidos ?? [];
  const [loadingDomainEmails, setLoadingDomainEmails] = useState(false);

  const fetchReputation = async () => {
    if (!selectedSite) return;
    setLoadingReputation(true);
    try {
      const response = await fetch(`/api/mailmarketing-send?domain=${encodeURIComponent(selectedSite)}`);
      const data = await response.json();
      setDomainReputation(data.success ? data.reputation : null);
    } catch (error) {
      console.error("Erro ao buscar reputação:", error);
    } finally {
      setLoadingReputation(false);
    }
  };

  useEffect(() => {
    fetchReputation();
  }, [selectedSite]);

  useEffect(() => {
    const fetchDomainEmails = async () => {
      if (!selectedSite) return;
      setLoadingDomainEmails(true);
      try {
        const [supabaseRes, panelRes] = await Promise.allSettled([
          fetch('/api/email-contas'),
          directAdminAPI.listEmails(selectedSite),
        ]);
        
        let allEmailsList: string[] = [];
        
        if (supabaseRes.status === 'fulfilled') {
          const result = await supabaseRes.value.json();
          const data = result.contas || result;
          if (Array.isArray(data)) {
            const supabaseEmails = data
              .filter((account: any) => {
                const emailDomain = account.email?.split('@')[1]?.toLowerCase();
                return emailDomain === selectedSite.toLowerCase();
              })
              .map((account: any) => account.email);
            allEmailsList = [...allEmailsList, ...supabaseEmails];
          }
        }
        
        if (panelRes.status === 'fulfilled' && Array.isArray(panelRes.value)) {
          const panelEmails = panelRes.value
            .map((account: { email?: string }) => account.email)
            .filter((email): email is string => Boolean(email));
          allEmailsList = [...allEmailsList, ...panelEmails];
        }
        
        const domainEmailsList = [...new Set(allEmailsList.filter((e: string) => e && e.includes('@')))];
        
        if (currentUserEmail) {
          const userDomain = currentUserEmail.split('@')[1]?.toLowerCase();
          if (userDomain === selectedSite.toLowerCase() && !domainEmailsList.includes(currentUserEmail)) {
            domainEmailsList.push(currentUserEmail);
          }
        }
        
        if (domainEmailsList.length === 0 && currentUserEmail) {
          domainEmailsList.push(currentUserEmail);
        }
        
        const sortedEmails = domainEmailsList.sort((a: string, b: string) => {
          const aLower = a.toLowerCase();
          const bLower = b.toLowerCase();
          const userEmail = currentUserEmail?.toLowerCase();
          const selectedDomain = selectedSite.toLowerCase();
          // Remetente por defeito do Mailmarketing: mailmarketing@dominio, quando existir,
          // tem sempre prioridade sobre o email do utilizador logado.
          if (aLower === `mailmarketing@${selectedDomain}`) return -1;
          if (bLower === `mailmarketing@${selectedDomain}`) return 1;
          if (aLower === userEmail) return -1;
          if (bLower === userEmail) return 1;
          if (aLower === `marketing@${selectedDomain}`) return -1;
          if (bLower === `marketing@${selectedDomain}`) return 1;
          if (aLower === `geral@${selectedDomain}` || aLower === `admin@${selectedDomain}`) return -1;
          if (bLower === `geral@${selectedDomain}` || bLower === `admin@${selectedDomain}`) return 1;
          return aLower.localeCompare(bLower);
        });
        
        const uniqueEmails = [...new Set(domainEmailsList)];
        setDomainEmails(uniqueEmails);
        if (uniqueEmails.length > 0 && !uniqueEmails.includes(senderEmail)) {
          setSenderEmail(uniqueEmails[0]);
        }
      } catch (error) {
        console.error("Erro ao buscar emails do domínio:", error);
      } finally {
        setLoadingDomainEmails(false);
      }
    };
    fetchDomainEmails();
  }, [selectedSite, currentUserEmail]);

  useEffect(() => {
    if (campaignToResend) {
      setSubject(campaignToResend.subject || "");
      setContent(campaignToResend.content || "");
    }
  }, [campaignToResend]);

  const handlePlanToggle = (plan: string) => {
    if (selectedPlans.includes(plan)) {
      setSelectedPlans(selectedPlans.filter((p: string) => p !== plan));
    } else {
      setSelectedPlans([...selectedPlans, plan]);
    }
  };

  const handleClearForm = () => {
    setSubject("");
    setContent("");
    setAttachments([]);
    setCampaignToResend?.(null);
  };

  const handleSend = async () => {
    const errors = [];
    if (!subject || subject.trim() === '') errors.push('Assunto do email é obrigatório');
    if (!content || content.trim() === '') errors.push('Conteúdo da mensagem é obrigatório');
    if (selectedPlans.length === 0) errors.push('Selecione pelo menos uma lista de destinatários');

    if (errors.length > 0) {
      setValidationErrors(errors);
      setShowValidationError(true);
      return;
    }

    setIsSending(true);

    try {
      let finalHtml = content;
      if (attachments.length > 0) {
        finalHtml += `<br/><div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #eee;"><strong>Anexos:</strong><ul style="list-style: none; padding: 0; margin-top: 8px;">`;
        attachments.forEach(url => {
          const fileName = url.split('/').pop() || "Documento";
          finalHtml += `<li style="margin-bottom: 8px;"><a href="${url}" target="_blank" style="color: #ea580c; text-decoration: underline; display: inline-flex; align-items: center; gap: 4px;">📎 ${fileName}</a></li>`;
        });
        finalHtml += `</ul></div>`;
      }

      const targetDomain = selectedSite || process.env.NEXT_PUBLIC_DEFAULT_DOMAIN || 'visualdesign.pt';

      const clientName = user?.user_metadata?.full_name || user?.user_metadata?.nome || senderEmail?.split('@')[0] || user?.email?.split('@')[0] || '';
      const clientEmail = senderEmail || user?.email || '';

      const response = await fetch('/api/mailmarketing-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lists: selectedPlans,
          subject,
          content: finalHtml,
          domain: targetDomain,
          clientName: clientName,
          clientEmail: clientEmail,
          sender: clientEmail ? `"${clientName || clientEmail}" <${clientEmail}>` : undefined
        })
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.error || result.message || "Erro ao enviar mensagem");
      }

      toast.success(result.message);
      fetchReputation();

      setAttachments([]);
      setShowSuccessDialog(true);
    } catch (error: any) {
      console.error("❌ ERRO:", error);
      toast.error(error.message || "Erro ao enviar mensagem");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full flex flex-col gap-3 animate-in fade-in duration-500">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
        <div className="lg:col-span-3 flex min-w-0 flex-col gap-3">
          <div className="bg-white dark:bg-zinc-900 border border-slate-100 dark:border-zinc-800 shadow-sm overflow-hidden flex flex-col min-h-[600px]">
            {/* no telemóvel: o título em cima e, por baixo, o remetente e os botões numa só coluna, a toda a largura
                (Silva, 14/10/2026: nada pode passar da largura do ecrã) */}
            <div className="bg-slate-200 dark:bg-zinc-800 px-3 py-2 border-b border-slate-300 dark:border-zinc-700 flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Newspaper className="w-5 h-5 text-slate-600 dark:text-zinc-400" />
                <h2 className="font-black text-slate-800 dark:text-zinc-200 uppercase tracking-widest text-xs whitespace-nowrap">Editor de Mensagem</h2>
              </div>
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <div className="mm-remetente flex items-center gap-1 bg-white dark:bg-zinc-900 rounded-sm border border-slate-300 dark:border-zinc-700 px-2">
                  <Mail className="w-4 h-4 text-slate-500 dark:text-zinc-400 shrink-0" />
                  <select
                    value={senderEmail}
                    onChange={(e) => setSenderEmail(e.target.value)}
                    disabled={domainEmails.length === 0}
                    className="h-full min-w-0 flex-1 px-1 text-xs font-bold text-slate-700 dark:text-zinc-300 bg-transparent border-none focus:outline-none focus:ring-0 sm:w-[220px]"
                  >
                    {loadingDomainEmails && !domainEmails.length ? (
                      <option value="">A carregar...</option>
                    ) : domainEmails.length === 0 ? (
                      <option value="">Nenhum email disponível</option>
                    ) : (
                      domainEmails.map((email) => (
                        <option key={email} value={email}>{email}</option>
                      ))
                    )}
                  </select>
                </div>
                <Button onClick={() => setShowTemplates(true)} className="w-full sm:w-auto !bg-slate-800 hover:!bg-red-600 text-white gap-2 font-black uppercase text-[10px] tracking-widest h-8 px-4 rounded-sm transition-all border-none">
                  <LayoutTemplate className="w-3 h-3" /> Templates
                </Button>
                <Button onClick={onGoToHistory} className="w-full sm:w-auto !bg-slate-800 hover:!bg-red-600 text-white gap-2 font-black uppercase text-[10px] tracking-widest h-8 px-4 rounded-sm transition-all border-none">
                  <HistoryIcon className="w-3 h-3" /> Histórico
                </Button>
              </div>
            </div>
            <div className="">
              <RichTextEditor value={content} onChange={setContent} placeholder="Escreva o corpo do seu email aqui..." className="min-h-[500px] border-none" noTopPadding>
                <div className="mm-assunto px-3 py-1 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center gap-2">
                  <span className="text-[10px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-widest shrink-0 border-r border-slate-200 dark:border-zinc-700 pr-2">Assunto</span>
                  <input type="text" placeholder="Escreva aqui o assunto da sua campanha..." value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full bg-transparent border-none focus:ring-0 outline-none text-sm font-bold text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 p-0" />
                  <MultiFileUpload value={attachments} onChange={setAttachments} folder="client-marketing" layout="minimal" showList={false} className="shrink-0" />
                </div>
              </RichTextEditor>
            </div>
            {/* no telemóvel os dois botões uns por baixo dos outros, a toda a largura (Silva, 14/10/2026) */}
            <div className="px-3 py-2 bg-slate-50 dark:bg-zinc-800/60 border-t border-slate-200 dark:border-zinc-800 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end [&>button]:w-full sm:[&>button]:w-auto">
              <Button type="button" onClick={handleClearForm} disabled={isSending} className="!bg-slate-100 hover:!bg-red-600 hover:!text-white text-slate-700 dark:!bg-zinc-800 dark:text-zinc-300 gap-2 font-black uppercase text-[10px] tracking-widest h-8 px-4 rounded-sm transition-all border border-slate-200 dark:border-zinc-700">
                Limpar
              </Button>
              <Button onClick={handleSend} disabled={isSending || !senderEmail} className="!bg-emerald-600 hover:!bg-red-600 text-white gap-2 font-black uppercase text-[10px] tracking-widest h-8 px-4 rounded-sm shadow-xl transition-all border-none">
                {isSending ? <Spinner className="w-3 h-3" /> : <Send className="w-3 h-3" />} Enviar
              </Button>
            </div>
          </div>
          <div className="bg-white dark:bg-zinc-900 p-3 rounded-lg border border-slate-100 dark:border-zinc-800 shadow-sm flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <FileIcon className="w-4 h-4 text-orange-600" /> Ficheiros em Anexo
              </h3>
              <span className="text-[10px] font-bold text-slate-500 dark:text-zinc-400 bg-slate-50 dark:bg-zinc-800 px-2 py-0.5 rounded-full border border-slate-100 dark:border-zinc-700">
                {attachments.length} Ficheiros
              </span>
            </div>
            <MultiFileUpload value={attachments} onChange={setAttachments} folder="client-marketing" layout="default" description="PDF, Imagens, Documentos (Máx 10MB)" />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="bg-white dark:bg-zinc-900 p-3 rounded-lg border border-slate-100 dark:border-zinc-800 shadow-sm flex flex-col gap-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">Destinatários</h3>
            <div className="flex flex-col gap-2">
              {listas.map(plan => (
                <div key={plan} className={`group rounded-lg border transition-all overflow-hidden ${selectedPlans.includes(plan) ? 'bg-orange-50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/40' : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700'}`}>
                  <div className="flex items-center gap-2 px-3 py-1">
                    <Checkbox id={`plan-${plan}`} checked={selectedPlans.includes(plan)} onCheckedChange={() => handlePlanToggle(plan)} />
                    <label htmlFor={`plan-${plan}`} className={`text-xs font-bold flex-1 cursor-pointer ${selectedPlans.includes(plan) ? 'text-orange-700 dark:text-orange-400' : 'text-slate-600 dark:text-zinc-400'}`}>
                      {plan}
                    </label>
                    <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => setAddContactList(plan)}
                        className="p-1.5 text-orange-600 hover:bg-orange-100 dark:hover:bg-orange-950/40 rounded-md transition-all"
                        title="Adicionar email a esta lista"
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const updated = await removerLista(selectedSite, plan);
                            setListas(updated);
                            setSelectedPlans(selectedPlans.filter(p => p !== plan));
                          } catch (error: any) {
                            toast.error(error.message || "Erro ao eliminar lista");
                          }
                        }}
                        className="p-1.5 text-slate-400 dark:text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md transition-all"
                        title="Eliminar lista"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              <button onClick={() => setShowNewListPopup(true)} className="w-fit mt-2 ml-1 text-[10px] font-bold text-orange-600 uppercase tracking-widest underline flex items-center gap-1">
                <Plus size={10} /> Criar nova lista
              </button>
            </div>
            {selectedSite && domainReputation && (
              <div className="flex flex-col gap-2 p-3 rounded-lg border border-slate-200/70 dark:border-zinc-700 shadow-sm">
                <div className="flex items-center justify-between">
                   <div>
                     <span className="text-sm font-bold text-slate-700 dark:text-zinc-300">Limite Diário</span>
                     <div className="text-[10px] text-red-500 font-medium">{`${domainReputation.remainingToday} de ${domainReputation.dailyLimit} emails disponíveis hoje`}</div>
                   </div>
                </div>
                <div className="h-2 bg-slate-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                   <div className="h-full bg-green-500" style={{ width: `${Math.min(((domainReputation.sentToday || 0) / domainReputation.dailyLimit) * 100, 100)}%` }} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {showTemplates && (
        <EmailTemplates
          onSelect={(html: string) => { setContent(html); setShowTemplates(false); }}
          onClose={() => setShowTemplates(false)}
          isAdminAccount={isAdminAccount}
          brandLogoUrl={companyLogoUrl}
          onBrandLogoChange={setCompanyLogoUrl}
        />
      )}
      {showNewListPopup && (
        <ModalPortal>
          <div className="fixed inset-0 bg-slate-900/20 dark:bg-black/60 flex items-center justify-center z-[100]">
            <form onSubmit={criarNovaLista} className="bg-white dark:bg-zinc-900 rounded-xl p-5 w-full max-w-sm mx-4">
              <h3 className="text-lg font-black text-slate-900 dark:text-white mb-3">Nova Lista</h3>
              <input autoFocus type="text" placeholder="Ex: Clientes VIP..." value={newListTitle} onChange={(e) => setNewListTitle(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 dark:text-white rounded-lg text-sm mb-3" />
              <div className="flex gap-3">
                <button type="submit" className="flex-1 bg-black text-white py-2 rounded-lg text-[10px] font-black uppercase">Adicionar</button>
                <button type="button" onClick={() => setShowNewListPopup(false)} className="flex-1 bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 py-2 rounded-lg text-[10px] font-black uppercase">Cancelar</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
      <ContactFormModal
        open={!!addContactList}
        onClose={() => setAddContactList(null)}
        editingSub={null}
        selectedSite={selectedSite}
        listas={listas}
        defaultList={addContactList || undefined}
        onSaved={() => {}}
      />
      {showSuccessDialog && (
        <ModalPortal>
          <div className="fixed inset-0 bg-slate-900/20 dark:bg-black/60 flex items-center justify-center z-[100]">
            <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 w-full max-w-sm mx-4 text-center">
              <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-950/30 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4"><Check className="w-6 h-6" /></div>
              <h3 className="text-base font-black text-slate-900 dark:text-white mb-4">Campanha na fila</h3>
              <button onClick={() => { setShowSuccessDialog(false); setSubject(""); setContent(""); }} className="w-full bg-emerald-600 text-white py-2 rounded-lg text-[10px] font-black uppercase">OK, Fechar Editor</button>
            </div>
          </div>
        </ModalPortal>
      )}
      {showValidationError && (
        <ModalPortal>
          <div className="fixed inset-0 bg-slate-900/20 dark:bg-black/60 flex items-center justify-center z-50">
            <div className="bg-white dark:bg-zinc-900 rounded-xl p-5 max-w-sm w-full mx-4 shadow-2xl">
              <div className="flex flex-col items-center gap-3 mb-3 text-center">
                <AlertTriangle className="w-10 h-10 text-red-600" />
                <h3 className="font-bold dark:text-white">Campos Obrigatórios</h3>
              </div>
              <div className="space-y-1.5 mb-4 text-center text-xs text-red-600 dark:text-red-400">
                {validationErrors.map((error, i) => <div key={i}>{error}</div>)}
              </div>
              <button onClick={() => setShowValidationError(false)} className="w-full bg-red-600 text-white py-2 rounded-lg font-black uppercase text-[10px]">Entendido</button>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

async function pedirContacto(body: object) {
  const res = await fetch('/api/mailmarketing-contactos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

/** A resposta de um contacto, na janela do painel, com o campo para responder */
function VerResposta({ domain, email, resposta }: { domain: string, email: string, resposta: Resposta }) {
  const { t, closeM } = useVH();
  const [texto, setTexto] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  return (
    <form className="mm-escolha" onSubmit={async (e) => {
      e.preventDefault();
      setAEnviar(true);
      try {
        await pedirContacto({ action: 'responder', domain, email, text: texto });
        toast.success('Resposta enviada.');
        closeM();
      } catch (error: any) {
        toast.error(error.message);
        setAEnviar(false);
      }
    }}>
      <h3><i className="fa-solid fa-comment" /> {email}</h3>
      <p><b>{resposta.assunto}</b></p>
      <p className="whitespace-pre-wrap">{resposta.texto}</p>
      <div className="f">
        <label>{t('Resposta')}</label>
        <textarea rows={4} required value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <div className="mfoot">
        <button type="button" className="btn g" onClick={closeM}>{t('Cancelar')}</button>
        <button type="submit" className="btn r" disabled={aEnviar}>{t('Responder')}</button>
      </div>
    </form>
  );
}

/** Escolha da lista, na janela do painel: para os contactos assinalados ou para o ficheiro que se vai importar */
function EscolherLista({ titulo, botao, listas, inicial, onEscolher }: { titulo: string, botao: string, listas: string[], inicial: string, onEscolher: (lista: string) => void }) {
  const { t, closeM } = useVH();
  const [lista, setLista] = useState(inicial);
  const [nova, setNova] = useState('');
  return (
    <form className="mm-escolha" onSubmit={(e) => {
      e.preventDefault();
      const nome = (lista || nova).trim();
      if (!nome) return;
      closeM();
      onEscolher(nome);
    }}>
      <h3><i className="fa-solid fa-list-check" /> {t(titulo)}</h3>
      <div className="f">
        <label>{t('Lista')}</label>
        <select value={lista} onChange={(e) => setLista(e.target.value)}>
          {listas.map(l => <option key={l} value={l}>{l}</option>)}
          <option value="">{t('Nova lista…')}</option>
        </select>
      </div>
      {!lista && (
        <div className="f">
          <label>{t('Nome da nova lista')}</label>
          <input autoFocus required data-ic="lista" value={nova} onChange={(e) => setNova(e.target.value)} />
        </div>
      )}
      <div className="mfoot">
        <button type="button" className="btn g" onClick={closeM}>{t('Cancelar')}</button>
        <button type="submit" className="btn r">{t(botao)}</button>
      </div>
    </form>
  );
}

function MailMarketingContacts({ currentUserEmail, selectedSite, setSelectedSite, sites, listas, setListas, searchTerm, setSearchTerm, isActive }: { currentUserEmail?: string, selectedSite: string, setSelectedSite: (s: string) => void, sites: any[], listas: string[], setListas?: React.Dispatch<React.SetStateAction<string[]>>, searchTerm: string, setSearchTerm: (value: string) => void, isActive: boolean }) {
  const chave = `mm:contactos:${currentUserEmail || ''}|${selectedSite}`;
  const [lidos, gravarSubs] = useGuardado<any[]>(chave);
  const subscribers = lidos ?? [];
  const setSubscribers = (muda: (prev: any[]) => any[]) => gravarSubs(muda(subscribers));
  const [loading, setLoading] = useState(false); // só durante a importação de um CSV
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingSub, setEditingSub] = useState<any>(null);
  const vh = useVH();
  const [activeListTab, setActiveListTab] = useState('Todos');
  const listaImportar = useRef('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // A descrição desta secção passa a viver na barra principal do painel (em
  // baixo do título), em vez de repetida aqui dentro — só enquanto esta aba
  // estiver mesmo visível, para não ficar presa quando se muda para Compor.
  const { setChrome } = useAdminSectionChrome();
  useEffect(() => {
    if (!isActive) return;
    setChrome({ description: 'Gerir todos os subscritores e as suas respetivas listas de envio.' });
    return () => setChrome(null);
  }, [isActive, setChrome]);

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setLoading(true);
      const text = await file.text();
      const lines = text.split('\n');
      if (lines.length < 2) {
        toast.error("Ficheiro CSV vazio ou inválido.");
        return;
      }
      
      const parseCSVLine = (line: string) => {
        const result = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          if (line[i] === '"') { inQuotes = !inQuotes; }
          else if (line[i] === ',' && !inQuotes) { result.push(current); current = ''; }
          else { current += line[i]; }
        }
        result.push(current);
        return result.map(c => c.trim().replace(/^"|"$/g, ''));
      };

      const headers = parseCSVLine(lines[0].toLowerCase());
      const emailIndex = headers.findIndex(h => h.includes('email') || h === 'e-mail 1 - value' || h === 'email address');
      const nameIndex = headers.findIndex(h => h === 'name' || h === 'first name' || h.includes('nome') || h === 'given name');
      
      if (emailIndex === -1) {
        toast.error("Não foi possível encontrar a coluna de E-mail no ficheiro CSV.");
        return;
      }

      const targetList = listaImportar.current;
      const contactos: { email: string, full_name: string }[] = [];
      for (let i = 1; i < lines.length; i++) {
        if (!lines[i].trim()) continue;
        const columns = parseCSVLine(lines[i]);
        const email = columns[emailIndex];
        if (email && email.includes('@')) contactos.push({ email, full_name: nameIndex !== -1 ? columns[nameIndex] || '' : '' });
      }

      const { feitos, ignorados } = await atribuirLista(selectedSite, targetList, contactos);
      setListas?.(prev => [...new Set([...prev, targetList])]);
      toast.success(`Foram importados ${feitos} emails para a lista «${targetList}».` + (ignorados ? ` Ficaram de fora ${ignorados} (inválidos, repetidos ou anulados).` : ''));
      fetchSubs();
    } catch (err) {
      toast.error("Ocorreu um erro ao processar o CSV.");
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // entrega, leitura, resposta e existência de cada contacto
  const [linhas, setLinhas] = useState<Record<string, Linha>>({});
  const lerRelatorio = async () => {
    const res = await fetch(`/api/mailmarketing-contactos?domain=${encodeURIComponent(selectedSite)}`, { cache: 'no-store' });
    if (res.ok) setLinhas((await res.json()).linhas || {});
  };
  const linha = (s: any): Partial<Linha> => linhas[String(s.email).toLowerCase()] || {};

  const verificar = async (ids: string[]) => {
    // um de cada vez e poucos: as sondagens saem do mesmo endereço que envia
    const escolhidos = subscribers.filter(s => ids.includes(s.id)).slice(0, 50);
    if (ids.length > 50) toast.info('Verificam-se 50 de cada vez.');
    try {
      for (const s of escolhidos) {
        const email = String(s.email).toLowerCase();
        const { existe } = await pedirContacto({ action: 'verificar', domain: selectedSite, email });
        setLinhas(prev => ({ ...prev, [email]: { ...prev[email], existe } }));
      }
      toast.success('Verificação concluída.');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const fetchSubs = async () => {
    lerRelatorio().catch(console.error);
    try {
      gravarSubs((await listarSubscritores(selectedSite)) || []);
    } catch (error) {
      console.error(error);
      toast.error("Erro ao carregar subscritores");
    }
  };

  // searchTerm filtra localmente (filteredSubscribers) — não precisa de recarregar do servidor a cada tecla.
  // Lê logo que a secção abre, para a lista aparecer assim que se clica; ao abrir o separador volta a ler.
  useEffect(() => { if (isActive || !naMemoria(chave)) fetchSubs(); }, [selectedSite, isActive]);

  const filteredSubscribers = subscribers.filter(s =>
    (!searchTerm || s.email.toLowerCase().includes(searchTerm.toLowerCase())) &&
    (activeListTab === 'Todos' || getContactLists(s).includes(activeListTab))
  );

  const handleDelete = async (id: string) => {
    if (!confirm("Remover email?")) return;
    try { await removerSubscritor(id, selectedSite); fetchSubs(); } catch (e) { toast.error("Erro ao remover"); }
  };

  // os contactos aparecem logo na lista e gravam-se por trás
  const atribuirSeleccionados = async (ids: string[], lista: string) => {
    const antes = subscribers;
    const escolhidos = antes.filter(s => ids.includes(s.id));
    gravarSubs(antes.map(s => ids.includes(s.id) ? { ...s, metadata: { ...s.metadata, lists: [...new Set([...getContactLists(s), lista])] } } : s));
    try {
      await atribuirLista(selectedSite, lista, escolhidos.map(s => ({ email: s.email })));
      setListas?.(prev => [...new Set([...prev, lista])]);
      toast.success(`${escolhidos.length} contacto(s) na lista «${lista}».`);
      fetchSubs();
    } catch (error: any) {
      gravarSubs(antes);
      toast.error(error.message || "Erro ao atribuir à lista");
    }
  };

  const pedirListaParaAtribuir = (ids: string[]) => vh.openM(
    <EscolherLista titulo="Atribuir à lista" botao="Atribuir" listas={listas} inicial={listas[0] || ''} onEscolher={(lista) => atribuirSeleccionados(ids, lista)} />
  );

  const pedirListaParaImportar = () => vh.openM(
    <EscolherLista titulo="Importar para a lista" botao="Escolher ficheiro CSV" listas={listas}
      inicial={listas.includes(activeListTab) ? activeListTab : listas[0] || ''}
      onEscolher={(lista) => { listaImportar.current = lista; fileInputRef.current?.click(); }} />
  );

  const handleBulkDelete = async (ids: string[]) => {
    if (!ids.length || !confirm(`Remover ${ids.length} email(s) seleccionado(s)?`)) return;
    try {
      await Promise.all(ids.map(id => removerSubscritor(id, selectedSite)));
      toast.success('Contactos removidos.');
    } catch (e) {
      toast.error('Erro ao remover os emails seleccionados');
    }
    fetchSubs();
  };

  const etiqueta = (texto: string) => <span key={texto} className="px-2.5 py-0.5 bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 rounded-full text-xs font-medium">{texto}</span>;

  return (
    <div className="mm-contactos">
      <input type="file" accept=".csv" className="hidden" ref={fileInputRef} onChange={handleCsvUpload} />
      {/* a lista padrão do painel: selector à esquerda, «Opções» à direita, páginas em baixo à direita */}
      {lidos && (
        <DataTable<any>
          id="mm-contactos"
          rows={filteredSubscribers}
          rowKey={(s) => s.id}
          search={(s) => s.email}
          umaLinha
          empilhar={false}
          empty="Ainda não há contactos"
          cabecalho={
            <select className="mm-filtro" aria-label={vh.t('Lista')} value={activeListTab} onChange={(e) => setActiveListTab(e.target.value)}>
              {['Todos', ...listas].map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          }
          bulk={[
            { t: 'Adicionar contacto', fa: 'fa-plus', sempre: true, run: () => { setEditingSub(null); setShowAddForm(true); } },
            { t: 'Importar CSV', fa: 'fa-upload', sempre: true, inativo: loading, run: pedirListaParaImportar },
            { t: 'Actualizar', fa: 'fa-rotate', sempre: true, run: () => { fetchSubs(); } },
            { t: 'Atribuir à lista', fa: 'fa-list-check', run: pedirListaParaAtribuir },
            { t: 'Verificar', fa: 'fa-envelope-circle-check', run: verificar },
            { t: 'Remover', fa: 'fa-trash', run: handleBulkDelete },
          ]}
          cols={[
            { k: 'email', t: 'Email', sort: (s) => s.email, cell: (s) => <span className="font-medium">{s.email}</span> },
            { k: 'dominio', t: 'Domínio', cell: (s) => etiqueta(s.metadata?.domain || '-') },
            { k: 'lista', t: 'Lista', cell: (s) => <div className="flex gap-1">{getContactLists(s).map(etiqueta)}</div> },
            { k: 'existe', t: 'Existe', cell: (s) => { const e = linha(s).existe; return e ? <span className={e === 'nao' ? 'text-red-600' : ''}>{vh.t(e === 'sim' ? 'Sim' : e === 'nao' ? 'Não' : 'Por confirmar')}</span> : '—'; } },
            { k: 'entregue', t: 'Entregue', cell: (s) => { const e = linha(s).entregue; return e ? vh.t(e === 'sim' ? 'Sim' : e === 'nao' ? 'Não' : 'Na fila') : '—'; } },
            { k: 'lido', t: 'Lido', cell: (s) => { const l = linha(s).lido; return l == null ? '—' : vh.t(l ? 'Sim' : 'Não'); } },
            { k: 'respondeu', t: 'Respondeu', cell: (s) => { const r = linha(s).resposta; return r ? <button title={vh.t('Ver a resposta')} aria-label={vh.t('Ver a resposta')} onClick={() => vh.openM(<VerResposta domain={selectedSite} email={s.email} resposta={r} />)} className="p-1.5 text-blue-600 rounded-md"><MessageSquare size={14} /></button> : '—'; } },
          ]}
          actions={(s) => (
            <div className="flex justify-center gap-2">
              <button title={vh.t('Verificar')} aria-label={vh.t('Verificar')} onClick={() => verificar([s.id])} className="p-1.5 text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white rounded-md transition-colors"><MailCheck size={14} /></button>
              <button title={vh.t('Editar')} aria-label={vh.t('Editar')} onClick={() => { setEditingSub(s); setShowAddForm(true); }} className="p-1.5 text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white rounded-md transition-colors"><Pencil size={14} /></button>
              <button title={vh.t('Remover')} aria-label={vh.t('Remover')} onClick={() => handleDelete(s.id)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 text-gray-500 dark:text-zinc-400 hover:text-red-600 rounded-md transition-colors"><Trash2 size={14} /></button>
            </div>
          )}
        />
      )}
      <ContactFormModal
        open={showAddForm}
        onClose={() => { setShowAddForm(false); setEditingSub(null); }}
        editingSub={editingSub}
        selectedSite={selectedSite}
        listas={listas}
        onSaved={(row, lists) => {
          // Actualiza a lista localmente com a resposta já recebida do servidor,
          // em vez de recarregar tudo (fetchSubs) — evita mostrar o skeleton de
          // loading sobre a tabela inteira outra vez só para reflectir 1 linha.
          setSubscribers(prev => {
            const exists = prev.some(s => s.id === row.id);
            return exists ? prev.map(s => (s.id === row.id ? row : s)) : [row, ...prev];
          });
          if (setListas) {
            setListas(prev => [...new Set([...prev, ...lists])]);
          }
        }}
      />
    </div>
  );
}

function MailMarketingCampaigns({ selectedSite, currentUserEmail, onResend, isActive }: { selectedSite: string, currentUserEmail?: string, onResend?: (c: any) => void, isActive: boolean }) {
  const chave = `mm:historico:${currentUserEmail || ''}|${selectedSite}`;
  const [campaigns, setCampaigns] = useGuardado<any[]>(chave);
  const [searchTerm, setSearchTerm] = useState('');

  const fetchCampaigns = async () => {
    try {
      setCampaigns((await listarCampanhas(selectedSite, currentUserEmail)) || []);
    } catch (error) {
      console.error(error);
      toast.error("Erro ao carregar campanhas");
    }
  };

  // Lê logo que a secção abre (mesmo com o separador escondido), para aparecer assim que se clica;
  // ao abrir o separador volta a ler sem apagar o que já está à vista.
  useEffect(() => { if (isActive || !naMemoria(chave)) fetchCampaigns(); }, [selectedSite, isActive]);

  const filteredCampaigns = (campaigns || []).filter(c => !searchTerm || c.subject?.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div className="w-full flex flex-col gap-3 animate-in fade-in duration-500">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="col-span-2 md:col-span-1 flex items-center gap-3 bg-white dark:bg-zinc-900 p-3 rounded-xl border border-slate-100 dark:border-zinc-800">
          <div className="w-9 h-9 shrink-0 bg-orange-50 dark:bg-orange-950/20 rounded-xl flex items-center justify-center"><BarChart3 className="w-4 h-4 text-orange-600" /></div>
          <h2 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">Histórico de Campanhas</h2>
        </div>
        <div className="flex flex-col justify-center bg-white dark:bg-zinc-900 p-3 rounded-xl border border-slate-100 dark:border-zinc-800 shadow-sm">
          <span className="text-[10px] font-black text-slate-400 dark:text-zinc-500 uppercase">Total Enviado</span>
          <p className="text-xl font-black dark:text-white">{campaigns ? campaigns.reduce((a, b) => a + (b.successful_sends || 0), 0) : '—'}</p>
        </div>
        <div className="flex flex-col justify-center bg-white dark:bg-zinc-900 p-3 rounded-xl border border-slate-100 dark:border-zinc-800 shadow-sm">
          <span className="text-[10px] font-black text-slate-400 dark:text-zinc-500 uppercase">Campanhas</span>
          <p className="text-xl font-black dark:text-white">{campaigns ? campaigns.length : '—'}</p>
        </div>
      </div>
      {campaigns && (
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-100 dark:border-zinc-800 shadow-sm overflow-hidden p-3">
          <div className="flex flex-col gap-3">
            {filteredCampaigns.map(camp => (
              <div key={camp.id} className="flex flex-wrap items-center justify-between gap-3 p-3 border border-slate-100 dark:border-zinc-800 rounded-xl hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-10 h-10 shrink-0 bg-slate-100 dark:bg-zinc-800 rounded-lg flex items-center justify-center"><Mail className="w-5 h-5 text-slate-400" /></div>
                  <div className="min-w-0"><h4 className="font-bold break-words dark:text-white">{camp.subject}</h4><p className="text-[10px] text-slate-400 dark:text-zinc-500 uppercase font-black">{new Date(camp.created_at).toLocaleString()}</p></div>
                </div>
                <div className="flex grow items-center justify-end gap-4">
                  <span className="whitespace-nowrap text-[10px] font-black uppercase tracking-wide text-slate-500">{camp.status === 'sent' ? 'Enviada' : camp.status === 'queued' || camp.status === 'waiting' ? 'Na fila' : camp.status === 'processing' || camp.status === 'sending' ? 'A enviar' : camp.status === 'partial_failed' ? 'Parcial' : camp.status === 'failed' ? 'Falhou' : camp.status || '—'}</span>
                  <div className="text-right"><p className="text-sm font-black dark:text-white">{`${camp.successful_sends || 0}/${camp.total_recipients || camp.recipient_count || 0}`}</p>{camp.target_audiences?.stats?.bounced > 0 && <p className="text-[10px] text-red-500 font-medium">{`${camp.target_audiences.stats.bounced} devolvidos`}</p>}</div>
                  <button onClick={() => onResend && onResend(camp)} className="p-2 hover:bg-orange-50 dark:hover:bg-orange-950/30 text-slate-400 hover:text-orange-600 rounded-lg"><RefreshCw size={14} /></button>
                  <button onClick={async () => { if (confirm("Remover campanha?")) { await removerCampanha(camp.id, currentUserEmail || ''); fetchCampaigns(); } }} className="p-2 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-600 rounded-lg"><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
