const { useState, useEffect, useMemo, useRef } = React;
const e = React.createElement;

const CURRENCY_NAMES = {
    USD: "US Dollar", EUR: "Euro", GBP: "British Pound", JPY: "Japanese Yen",
    AUD: "Australian Dollar", CAD: "Canadian Dollar", CHF: "Swiss Franc",
    CNY: "Chinese Yuan", HKD: "Hong Kong Dollar", NZD: "New Zealand Dollar",
    SEK: "Swedish Krona", KRW: "South Korean Won", SGD: "Singapore Dollar",
    NOK: "Norwegian Krone", MXN: "Mexican Peso", INR: "Indian Rupee",
    ZAR: "South African Rand", BRL: "Brazilian Real", TRY: "Turkish Lira"
};

// Public proxy to bypass browser security locks when running from raw folders
const PROXY = "https://corsproxy.io/?";

function FXCheckerApp() {
    const [currencies] = useState(Object.keys(CURRENCY_NAMES));
    const [fromCurrency, setFromCurrency] = useState("USD");
    const [toCurrency, setToCurrency] = useState("EUR");
    const [amount, setAmount] = useState("100");
    const [rates, setRates] = useState({});
    const [isOffline, setIsOffline] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [favorites, setFavorites] = useState(() => {
        const saved = localStorage.getItem("fx_favorites");
        return saved ? JSON.parse(saved) : ["USD-EUR", "GBP-USD", "EUR-JPY"];
    });
    const [logs, setLogs] = useState(() => {
        const saved = localStorage.getItem("fx_conversion_logs");
        return saved ? JSON.parse(saved) : [];
    });
    const [chartRange, setChartRange] = useState("1M");
    const [theme, setTheme] = useState("dark");

    const chartRef = useRef(null);
    const chartInstance = useRef(null);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const urlFrom = params.get("from");
        const urlTo = params.get("to");
        if (urlFrom && CURRENCY_NAMES[urlFrom.toUpperCase()]) setFromCurrency(urlFrom.toUpperCase());
        if (urlTo && CURRENCY_NAMES[urlTo.toUpperCase()]) setToCurrency(urlTo.toUpperCase());
    }, []);

    useEffect(() => {
        const params = new URLSearchParams();
        params.set("from", fromCurrency);
        params.set("to", toCurrency);
        window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
    }, [fromCurrency, toCurrency]);

    useEffect(() => {
        localStorage.setItem("fx_favorites", JSON.stringify(favorites));
    }, [favorites]);

    useEffect(() => {
        localStorage.setItem("fx_conversion_logs", JSON.stringify(logs));
    }, [logs]);

    useEffect(() => {
        async function fetchLiveRates() {
            try {
                // Wrapped in proxy to bypass local browser security blocks
                const targetUrl = `https://api.frankfurter.app/latest?base=${fromCurrency}`;
                const res = await fetch(PROXY + encodeURIComponent(targetUrl));
                if (!res.ok) throw new Error("Offline");
                const data = await res.json();
                const updatedRates = { ...data.rates, [fromCurrency]: 1 };
                setRates(updatedRates);
                setIsOffline(false);
                localStorage.setItem(`rates_cache_${fromCurrency}`, JSON.stringify(updatedRates));
            } catch (err) {
                setIsOffline(true);
                const cached = localStorage.getItem(`rates_cache_${fromCurrency}`);
                if (cached) setRates(JSON.parse(cached));
            }
        }
        fetchLiveRates();
    }, [fromCurrency]);

    useEffect(() => {
        async function renderHistoricalChart() {
            if (!chartRef.current || !rates[toCurrency]) return;
            let startDate = new Date();
            if (chartRange === "1W") startDate.setDate(startDate.getDate() - 7);
            else if (chartRange === "1M") startDate.setMonth(startDate.getMonth() - 1);
            else if (chartRange === "1Y") startDate.setFullYear(startDate.getFullYear() - 1);
            else if (chartRange === "5Y") startDate.setFullYear(startDate.getFullYear() - 5);
            
            const formattedStart = startDate.toISOString().split('T')[0];
            try {
                // Wrapped in proxy to bypass local browser security blocks
                const targetUrl = `https://api.frankfurter.app/${formattedStart}..?base=${fromCurrency}&symbols=${toCurrency}`;
                const res = await fetch(PROXY + encodeURIComponent(targetUrl));
                if (!res.ok) return;
                const data = await res.json();
                const labels = Object.keys(data.rates);
                const dataPoints = labels.map(date => data.rates[date][toCurrency]);

                if (chartInstance.current) chartInstance.current.destroy();
                const ctx = chartRef.current.getContext('2d');
                chartInstance.current = new Chart(ctx, {
                    type: 'line',
                    data: {
                        labels,
                        datasets: [{
                            label: `${fromCurrency}/${toCurrency}`,
                            data: dataPoints,
                            borderColor: '#3b82f6',
                            backgroundColor: 'rgba(59, 130, 246, 0.05)',
                            borderWidth: 2,
                            fill: true,
                            tension: 0.1,
                            pointRadius: labels.length > 40 ? 0 : 2
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: {
                            x: { grid: { display: false }, ticks: { color: '#64748b', font: { size: 10 } } },
                            y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#64748b', font: { size: 10 } } }
                        }
                    }
                });
            } catch (e) {}
        }
        renderHistoricalChart();
    }, [fromCurrency, toCurrency, chartRange, rates]);

    const convertedAmount = useMemo(() => {
        if (!rates[toCurrency] || isNaN(amount)) return "0.00";
        return (parseFloat(amount) * rates[toCurrency]).toFixed(2);
    }, [amount, toCurrency, rates]);

    const logConversion = () => {
        if (!amount || isNaN(amount)) return;
        setLogs([{
            id: Date.now(),
            timestamp: new Date().toLocaleTimeString(),
            from: fromCurrency,
            to: toCurrency,
            amount: amount,
            result: convertedAmount
        }, ...logs]);
    };

    const exportToCSV = () => {
        if (logs.length === 0) return alert("No history logs found.");
        let csv = "Timestamp,From,Amount,To,Result\n" + logs.map(l => `${l.timestamp},${l.from},${l.amount},${l.to},${l.result}`).join("\n");
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.setAttribute('href', url);
        a.setAttribute('download', 'conversion_history.csv');
        a.click();
    };

    const filteredCurrencies = currencies.filter(c => c.toLowerCase().includes(searchQuery.toLowerCase()));

    return e("div", { class: `min-h-screen flex flex-col ${theme === 'dark' ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}` },
        e("header", { class: `border-b px-6 py-4 flex justify-between items-center ${theme === 'dark' ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'}` },
            e("div", null, 
                e("h1", { class: "text-lg font-bold tracking-tight" }, "FX Checker Dashboard"),
                e("p", { class: "text-xs text-slate-400" }, "Live Real-Time Market Feed")
            ),
            e("div", { class: "flex items-center gap-3" },
                e("button", { 
                    onClick: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
                    class: "text-xs px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                }, `Theme: ${theme.toUpperCase()}`),
                e("span", { class: `text-xs px-2.5 py-1 rounded-full font-medium ${isOffline ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'}` }, 
                    isOffline ? "Offline Mode" : "System Connected"
                )
            )
        ),
        e("main", { class: "flex-1 p-6 max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-6" },
            e("section", { class: `lg:col-span-2 p-6 rounded-2xl border flex flex-col justify-between ${theme === 'dark' ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}` },
                e("div", null,
                    e("div", { class: "grid grid-cols-1 sm:grid-cols-5 gap-4 items-center mb-6" },
                        e("div", { class: "sm:col-span-2" },
                            e("label", { class: "block text-xs text-slate-400 mb-1" }, "Send Amount"),
                            e("input", { type: "number", value: amount, onChange: e => setAmount(e.target.value), class: "w-full px-3 py-2 bg-slate-950 text-white border border-slate-700 rounded-xl text-md font-bold focus:outline-none" })
                        ),
                        e("div", { class: "sm:col-span-1 flex justify-center pt-4" },
                            e("button", { onClick: () => { setFromCurrency(toCurrency); setToCurrency(fromCurrency); }, class: "w-10 h-10 bg-blue-600 hover:bg-blue-700 rounded-full text-white font-bold" }, "⇅")
                        ),
                        e("div", { class: "sm:col-span-2" },
                            e("label", { class: "block text-xs text-slate-400 mb-1" }, "Conversion Vector"),
                            e("div", { class: "flex gap-2" },
                                e("select", { value: fromCurrency, onChange: e => setFromCurrency(e.target.value), class: "w-1/2 p-2 bg-slate-800 text-white text-xs rounded-lg" }, currencies.map(c => e("option", { key: c, value: c }, c))),
                                e("select", { value: toCurrency, onChange: e => setToCurrency(e.target.value), class: "w-1/2 p-2 bg-slate-800 text-white text-xs rounded-lg" }, currencies.map(c => e("option", { key: c, value: c }, c)))
                            )
                        )
                    ),
                    e("div", { class: "p-6 bg-slate-950 rounded-xl mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center border border-slate-800" },
                        e("div", null,
                            e("p", { class: "text-xs text-slate-400" }, `${amount} ${fromCurrency} =`),
                            e("h2", { class: "text-2xl font-black text-blue-500 my-1" }, `${convertedAmount} ${toCurrency}`),
                            e("p", { class: "text-[10px] text-slate-500" }, `1 ${fromCurrency} = ${rates[toCurrency] || "1.00"} ${toCurrency}`)
                        ),
                        e("button", { onClick: logConversion, class: "mt-4 sm:mt-0 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-slate-200" }, "Log Conversion")
                    )
                ),
                e("div", null,
                    e("div", { class: "flex justify-between items-center mb-2" },
                        e("h3", { class: "text-xs font-bold text-slate-400" }, `Historical Window (${fromCurrency}/${toCurrency})`),
                        e("div", { class: "flex gap-1 bg-slate-800 p-1 rounded" }, ["1W", "1M", "1Y", "5Y"].map(r => 
                            e("button", { key: r, onClick: () => setChartRange(r), class: `px-2 py-0.5 text-[10px] rounded ${chartRange === r ? 'bg-blue-600 text-white font-bold' : 'text-slate-400'}` }, r)
                        ))
                    ),
                    e("div", { class: "h-40 w-full relative" }, e("canvas", { ref: chartRef }))
                )
            ),
            e("aside", { class: "flex flex-col gap-6" },
                e("div", { class: `p-6 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}` },
                    e("h3", { class: "text-xs font-bold mb-2 text-slate-400" }, "Filter Currency Matrix"),
                    e("input", { type: "text", placeholder: "Search tags...", value: searchQuery, onChange: e => setSearchQuery(e.target.value), class: "w-full px-3 py-1.5 bg-transparent border border-slate-700 rounded-xl text-xs text-white focus:outline-none" }),
                    e("div", { class: "mt-3 max-h-32 overflow-y-auto space-y-1" }, filteredCurrencies.slice(0, 4).map(c => 
                        e("div", { key: c, class: "flex justify-between items-center text-[11px] py-1 border-b border-slate-800/40" },
                            e("span", null, `${c} - ${CURRENCY_NAMES[c]}`),
                            e("button", { onClick: () => { if(favorites.includes(`USD-${c}`)) setFavorites(favorites.filter(f => f !== `USD-${c}`)); else setFavorites([...favorites, `USD-${c}`]) }, class: "text-blue-400 hover:underline" }, favorites.includes(`USD-${c}`) ? "★ Active" : "☆ Watch")
                        )
                    ))
                ),
                e("div", { class: `p-6 rounded-2xl border flex-1 ${theme === 'dark' ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}` },
                    e("h3", { class: "text-xs font-bold mb-3 text-slate-400" }, "Quick Watchlist pairs"),
                    e("div", { class: "space-y-2" }, favorites.map(f => 
                        e("div", { key: f, onClick: () => { const [b,t] = f.split("-"); setFromCurrency(b); setToCurrency(t); }, class: "p-2.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-xl cursor-pointer flex justify-between items-center text-xs" },
                            e("span", { class: "font-bold text-white" }, f),
                            e("span", { class: "text-[10px] text-slate-500" }, "Analyze ↗")
                        )
                    ))
                )
            )
        ),
        e("footer", { class: "p-6 max-w-7xl mx-auto w-full" },
            e("div", { class: `p-6 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}` },
                e("div", { class: "flex justify-between items-center mb-3" },
                    e("h3", { class: "text-xs font-bold text-slate-400" }, "Conversion Audit Logs"),
                    e("button", { onClick: exportToCSV, class: "px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold" }, "Export Spreadsheet (.CSV)")
                ),
                e("div", { class: "overflow-x-auto max-h-32" },
                    e("table", { class: "w-full text-left text-[11px] text-slate-400" },
                        e("thead", null, e("tr", { class: "text-slate-300 border-b border-slate-800" }, e("th", { class: "pb-1" }, "Timestamp"), e("th", { class: "pb-1" }, "Vector"), e("th", { class: "pb-1 text-right" }, "Output Summary"))),
                        e("tbody", null, logs.map(l => 
                            e("tr", { key: l.id }, e("td", { class: "py-1" }, l.timestamp), e("td", { class: "py-1 font-bold text-white" }, `${l.from} → ${l.to}`), e("td", { class: "py-1 text-right text-blue-400 font-bold" }, `${l.amount} = ${l.result}`))
                        ), logs.length === 0 && e("tr", null, e("td", { colSpan: 3, class: "text-center py-2 text-slate-600" }, "No conversion records tracked yet.")))
                    )
                )
            )
        )
    );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(e(FXCheckerApp));