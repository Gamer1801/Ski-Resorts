(function () {
  const url = window.SUPABASE_URL;
  const key = window.SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("DEIN-PROJEKT") || key.includes("DEIN_")) {
    console.warn("Bitte zuerst js/config.js mit deinen Supabase-Zugangsdaten ausfüllen.");
    window.dbReady = false;
    return;
  }
  window.sb = window.supabase.createClient(url, key);
  window.dbReady = true;

  window.STATUS_LABELS = {
    open: "Geöffnet",
    preparing: "In Vorbereitung",
    closed: "Geschlossen"
  };
  window.STATUS_CLASS = {
    open: "open",
    preparing: "preparing",
    closed: "closed"
  };
  window.TYPE_LABELS = {
    lift: "Lift",
    piste: "Piste",
    hut: "Hütte",
    offer: "Besonderes Angebot"
  };

  window.escapeHTML = function (value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  };

  window.loadItems = async function () {
    if (!window.dbReady) return [];
    const { data, error } = await window.sb.from("resort_items")
      .select("*").order("type").order("name");
    if (error) throw error;
    return data || [];
  };

  window.subscribeItems = function (callback) {
    if (!window.dbReady) return null;
    return window.sb.channel("public-resort-items")
      .on("postgres_changes", { event: "*", schema: "public", table: "resort_items" }, callback)
      .subscribe();
  };

  window.showConfigWarning = function () {
    if (!window.dbReady) {
      const el = document.getElementById("config-warning");
      if (el) el.hidden = false;
    }
  };
})();
