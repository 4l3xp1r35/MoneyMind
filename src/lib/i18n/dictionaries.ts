export const LOCALES = ["en", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", pt: "Português" };

const en = {
  // navigation
  "nav.dashboard": "Dashboard",
  "nav.accounts": "Accounts",
  "nav.transactions": "Transactions",
  "nav.budget": "Budget",
  "nav.goals": "Goals",
  "nav.debts": "Debts",
  "nav.investments": "Investments",
  "nav.settings": "Settings",
  "nav.vehicles": "Vehicles",
  "nav.shopping": "Lists",
  "nav.soon": "Soon",
  "nav.group.finance": "Finances",
  "nav.group.life": "Personal",
  "vehicles.title": "Vehicles",
  "vehicles.charge": "Charge",
  "vehicles.comingSoon": "Coming soon",
  "vehicles.description": "Track your vehicles' costs — fuel, insurance, maintenance, taxes and more — all in one place.",
  "vehicles.back": "Back to dashboard",

  // user menu
  "menu.profile": "Profile & account",
  "menu.theme": "Theme",
  "menu.language": "Language",
  "menu.switchAccount": "Switch user",
  "menu.addAccount": "Sign in as another user",
  "menu.forget": "Forget {email} on this device",
  "menu.signOut": "Sign out",
  "menu.open": "Open account menu",

  // theme
  "theme.light": "Light",
  "theme.dark": "Dark",
  "theme.system": "System",

  // settings
  "settings.title": "Settings",
  "settings.subtitle": "Manage your profile, preferences, categories and transaction types",
  "settings.tab.setup": "Getting started",
  "settings.tab.categories": "Categories",
  "settings.tab.rules": "Rules",
  "settings.tab.integrations": "Integrations",
  "settings.tab.types": "Types",
  "settings.tab.platforms": "Platforms",
  "settings.tab.navigation": "Navigation Bar",
  "settings.tab.account": "Account",
  "settings.searchCategories": "Search categories…",

  // profile & preferences
  "profile.title": "Profile",
  "profile.name": "Name",
  "profile.email": "Email",
  "profile.emailHint": "The email is used to sign in and can't be changed here.",
  "profile.save": "Save",
  "profile.saving": "Saving…",
  "profile.saved": "Saved",
  "profile.password": "Password",
  "profile.currentPassword": "Current password",
  "profile.newPassword": "New password",
  "profile.confirmPassword": "Confirm new password",
  "profile.changePassword": "Change password",
  "profile.setPassword": "Set a password",
  "profile.passwordMismatch": "The new passwords don't match.",
  "profile.passwordLength": "The password must be between 8 and 72 characters.",
  "profile.passwordChanged": "Password updated.",
  "profile.noPasswordHint": "You sign in with GitHub. Set a password to also sign in with your email.",
  "prefs.title": "Preferences",
  "prefs.themeHint": "System follows your device's light/dark setting.",

  // onboarding
  "onb.welcome": "Welcome to MoneyMind",
  "onb.setup": "Setup",
  "onb.step.categories": "Categories",
  "onb.step.accounts": "Accounts",
  "onb.step.import": "Import",
  "onb.exit": "Exit setup",
  "onb.cat.intro": "Start by choosing the categories you want to use for your transactions. You can change them later in Settings.",
  "onb.cat.expense": "Expense Categories",
  "onb.cat.income": "Income Categories",
  "onb.cat.counts": "{existing} existing · {n} new",
  "onb.cat.selected": "{n} selected",
  "onb.cat.addOwn": "Add your own…",
  "onb.add": "Add",
  "onb.alreadyAdded": "Already added",
  "onb.cat.skip": "Skip — use a general “UNKNOWN” category",
  "onb.cat.skipKeep": "Skip — keep my current categories",
  "onb.cat.continue": "Continue with {n} categories",
  "onb.cat.add": "Add {n} categories",
  "onb.saving": "Saving…",
  "onb.acc.intro": "Now add the accounts where your money lives (bank, card, cash…). The first one will be your main account.",
  "onb.acc.introMore": "Add any other accounts where your money lives (bank, card, cash…).",
  "onb.acc.name": "Account name",
  "onb.acc.placeholder": "e.g. Bank Account, Cash, Credit Card",
  "onb.acc.main": "Main",
  "onb.acc.remove": "Remove {name}",
  "onb.acc.duplicate": "An account with that name was already added",
  "onb.acc.skip": "Skip — use a single “Main Account”",
  "onb.acc.skipKeep": "Skip — keep my current accounts",
  "onb.acc.finish": "Finish with {n} accounts",
  "onb.acc.add": "Add {n} accounts",
  "onb.imp.intro": "Almost done! Bring in your history by importing your bank statements, or skip and add transactions later.",
  "onb.imp.title": "Import transactions",
  "onb.imp.desc": "Upload one or more CSV or PDF bank statements and choose the account each one belongs to.",
  "onb.imp.skip": "Skip — go to the dashboard",

  // setup checklist
  "setup.progress": "Setup progress",
  "setup.doneOf": "{done} of {total} done",
  "setup.runAgain": "Run setup again",
  "setup.open": "Open",
  "setup.showReminder": "Show the setup reminder on the dashboard again",
  "setup.banner": "Finish setting up MoneyMind · {done}/{total} done",
  "setup.next": "Next:",
  "setup.seeAll": "See all",
  "setup.hide": "Hide",
  "setup.categories.title": "Create your categories",
  "setup.categories.done": "{n} categories set up.",
  "setup.categories.todo": "You're only using the general UNKNOWN category. Add categories like Groceries or Salary.",
  "setup.categories.action": "Add categories",
  "setup.accounts.title": "Add your accounts",
  "setup.accounts.done": "{n} accounts set up.",
  "setup.accounts.todo": "Add the bank accounts, cards and cash you use.",
  "setup.accounts.action": "Add accounts",
  "setup.transactions.title": "Import your transactions",
  "setup.transactions.done": "{n} transactions so far.",
  "setup.transactions.todo": "Import your bank statements (CSV or PDF) to bring in your history.",
  "setup.transactions.action": "Import statements",
  "setup.uncategorized.title": "Categorize UNKNOWN transactions",
  "setup.uncategorized.done": "No transactions left in UNKNOWN.",
  "setup.uncategorized.todo": "{n} transactions are still in UNKNOWN.",
  "setup.uncategorized.action": "Review transactions",
  "setup.rules.title": "Create auto-category rules",
  "setup.rules.done": "{n} rules categorize imports automatically.",
  "setup.rules.todo": "Rules categorize imported transactions automatically by description.",
  "setup.rules.action": "Manage rules",
  "setup.budget.title": "Set a budget",
  "setup.budget.done": "{n} budgets set.",
  "setup.budget.todo": "Set monthly limits for your spending categories.",
  "setup.budget.action": "Create budget",
  "setup.goals.title": "Set a savings goal",
  "setup.goals.done": "{n} goals set.",
  "setup.goals.todo": "Track what you're saving for.",
  "setup.goals.action": "Create goal",

  // common
  "common.unknownError": "Unknown error",
};

export type MessageKey = keyof typeof en;

const pt: Record<MessageKey, string> = {
  "nav.dashboard": "Painel",
  "nav.accounts": "Contas",
  "nav.transactions": "Transações",
  "nav.budget": "Orçamento",
  "nav.goals": "Objetivos",
  "nav.debts": "Dívidas",
  "nav.investments": "Investimentos",
  "nav.settings": "Definições",
  "nav.vehicles": "Veículos",
  "nav.shopping": "Listas",
  "nav.soon": "Em breve",
  "nav.group.finance": "Finanças",
  "nav.group.life": "Pessoal",
  "vehicles.title": "Veículos",
  "vehicles.charge": "Carregamento",
  "vehicles.comingSoon": "Brevemente",
  "vehicles.description": "Acompanha os custos dos teus veículos — combustível, seguro, manutenção, impostos e mais — tudo num só lugar.",
  "vehicles.back": "Voltar ao painel",

  "menu.profile": "Perfil e conta",
  "menu.theme": "Tema",
  "menu.language": "Idioma",
  "menu.switchAccount": "Mudar de utilizador",
  "menu.addAccount": "Entrar com outro utilizador",
  "menu.forget": "Esquecer {email} neste dispositivo",
  "menu.signOut": "Terminar sessão",
  "menu.open": "Abrir menu da conta",

  "theme.light": "Claro",
  "theme.dark": "Escuro",
  "theme.system": "Sistema",

  "settings.title": "Definições",
  "settings.subtitle": "Gere o teu perfil, preferências, categorias e tipos de transação",
  "settings.tab.setup": "Primeiros passos",
  "settings.tab.categories": "Categorias",
  "settings.tab.rules": "Regras",
  "settings.tab.integrations": "Integrações",
  "settings.tab.types": "Tipos",
  "settings.tab.platforms": "Plataformas",
  "settings.tab.navigation": "Barra de navegação",
  "settings.tab.account": "Conta",
  "settings.searchCategories": "Pesquisar categorias…",

  "profile.title": "Perfil",
  "profile.name": "Nome",
  "profile.email": "Email",
  "profile.emailHint": "O email é usado para iniciar sessão e não pode ser alterado aqui.",
  "profile.save": "Guardar",
  "profile.saving": "A guardar…",
  "profile.saved": "Guardado",
  "profile.password": "Palavra-passe",
  "profile.currentPassword": "Palavra-passe atual",
  "profile.newPassword": "Nova palavra-passe",
  "profile.confirmPassword": "Confirmar nova palavra-passe",
  "profile.changePassword": "Alterar palavra-passe",
  "profile.setPassword": "Definir palavra-passe",
  "profile.passwordMismatch": "As novas palavras-passe não coincidem.",
  "profile.passwordLength": "A palavra-passe tem de ter entre 8 e 72 caracteres.",
  "profile.passwordChanged": "Palavra-passe atualizada.",
  "profile.noPasswordHint": "Inicias sessão com o GitHub. Define uma palavra-passe para entrares também com o teu email.",
  "prefs.title": "Preferências",
  "prefs.themeHint": "Sistema segue a definição clara/escura do teu dispositivo.",

  "onb.welcome": "Bem-vindo ao MoneyMind",
  "onb.setup": "Configuração",
  "onb.step.categories": "Categorias",
  "onb.step.accounts": "Contas",
  "onb.step.import": "Importar",
  "onb.exit": "Sair da configuração",
  "onb.cat.intro": "Começa por escolher as categorias que queres usar nas tuas transações. Podes alterá-las depois nas Definições.",
  "onb.cat.expense": "Categorias de despesa",
  "onb.cat.income": "Categorias de receita",
  "onb.cat.counts": "{existing} existentes · {n} novas",
  "onb.cat.selected": "{n} selecionadas",
  "onb.cat.addOwn": "Adicionar outra…",
  "onb.add": "Adicionar",
  "onb.alreadyAdded": "Já adicionada",
  "onb.cat.skip": "Saltar — usar uma categoria geral “UNKNOWN”",
  "onb.cat.skipKeep": "Saltar — manter as categorias atuais",
  "onb.cat.continue": "Continuar com {n} categorias",
  "onb.cat.add": "Adicionar {n} categorias",
  "onb.saving": "A guardar…",
  "onb.acc.intro": "Agora adiciona as contas onde está o teu dinheiro (banco, cartão, dinheiro…). A primeira será a tua conta principal.",
  "onb.acc.introMore": "Adiciona outras contas onde está o teu dinheiro (banco, cartão, dinheiro…).",
  "onb.acc.name": "Nome da conta",
  "onb.acc.placeholder": "ex.: Conta à ordem, Dinheiro, Cartão de crédito",
  "onb.acc.main": "Principal",
  "onb.acc.remove": "Remover {name}",
  "onb.acc.duplicate": "Já foi adicionada uma conta com esse nome",
  "onb.acc.skip": "Saltar — usar uma única “Main Account”",
  "onb.acc.skipKeep": "Saltar — manter as contas atuais",
  "onb.acc.finish": "Terminar com {n} contas",
  "onb.acc.add": "Adicionar {n} contas",
  "onb.imp.intro": "Quase pronto! Traz o teu histórico importando os extratos bancários, ou salta e adiciona transações mais tarde.",
  "onb.imp.title": "Importar transações",
  "onb.imp.desc": "Envia um ou mais extratos em CSV ou PDF e escolhe a conta de cada um.",
  "onb.imp.skip": "Saltar — ir para o painel",

  "setup.progress": "Progresso da configuração",
  "setup.doneOf": "{done} de {total} concluídos",
  "setup.runAgain": "Repetir configuração",
  "setup.open": "Abrir",
  "setup.showReminder": "Voltar a mostrar o lembrete no painel",
  "setup.banner": "Termina a configuração do MoneyMind · {done}/{total} concluídos",
  "setup.next": "Próximo:",
  "setup.seeAll": "Ver tudo",
  "setup.hide": "Ocultar",
  "setup.categories.title": "Criar as tuas categorias",
  "setup.categories.done": "{n} categorias configuradas.",
  "setup.categories.todo": "Estás só a usar a categoria geral UNKNOWN. Adiciona categorias como Supermercado ou Salário.",
  "setup.categories.action": "Adicionar categorias",
  "setup.accounts.title": "Adicionar as tuas contas",
  "setup.accounts.done": "{n} contas configuradas.",
  "setup.accounts.todo": "Adiciona as contas bancárias, cartões e dinheiro que usas.",
  "setup.accounts.action": "Adicionar contas",
  "setup.transactions.title": "Importar as tuas transações",
  "setup.transactions.done": "{n} transações até agora.",
  "setup.transactions.todo": "Importa os teus extratos (CSV ou PDF) para trazer o histórico.",
  "setup.transactions.action": "Importar extratos",
  "setup.uncategorized.title": "Categorizar transações UNKNOWN",
  "setup.uncategorized.done": "Não há transações em UNKNOWN.",
  "setup.uncategorized.todo": "{n} transações ainda estão em UNKNOWN.",
  "setup.uncategorized.action": "Rever transações",
  "setup.rules.title": "Criar regras de categorização",
  "setup.rules.done": "{n} regras categorizam importações automaticamente.",
  "setup.rules.todo": "As regras categorizam as transações importadas pela descrição.",
  "setup.rules.action": "Gerir regras",
  "setup.budget.title": "Definir um orçamento",
  "setup.budget.done": "{n} orçamentos definidos.",
  "setup.budget.todo": "Define limites mensais para as tuas categorias de despesa.",
  "setup.budget.action": "Criar orçamento",
  "setup.goals.title": "Definir um objetivo de poupança",
  "setup.goals.done": "{n} objetivos definidos.",
  "setup.goals.todo": "Acompanha aquilo para que estás a poupar.",
  "setup.goals.action": "Criar objetivo",

  "common.unknownError": "Erro desconhecido",
};

export const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, pt };

/** Locale used for dates, months and numbers; kept in sync by I18nProvider. */
let activeLocale: Locale = DEFAULT_LOCALE;
export function setActiveLocale(l: Locale) { activeLocale = l; }
export function intlLocale(): string { return activeLocale === "pt" ? "pt-PT" : "en-IE"; }

/** Translate outside React components (helpers, chart formatters); uses the active language. */
export function tr(key: MessageKey | (string & {}), vars?: Record<string, string | number>): string {
  return translate(activeLocale, key, vars);
}

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** Portuguese for UI text that uses its English wording as the key (see ./pt.ts). */
import { ptPhrases } from "./pt";

const phrasebooks: Partial<Record<Locale, Record<string, string>>> = { pt: ptPhrases };

/**
 * Translates a dictionary key ("nav.dashboard") or an English UI string ("Save").
 * Unknown text falls back to the English original. {name} placeholders are filled from vars.
 */
export function translate(locale: Locale, key: MessageKey | (string & {}), vars?: Record<string, string | number>): string {
  const msg = (key in en ? dictionaries[locale]?.[key as MessageKey] ?? en[key as MessageKey] : phrasebooks[locale]?.[key]) ?? key;
  return vars ? msg.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`)) : msg;
}
