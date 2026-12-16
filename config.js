// 部署好 Apps Script 後，把網址（結尾是 /exec）貼在這裡
window.BUS_API_URL = 'https://script.google.com/macros/s/AKfycbxKf5Wn77I40R8Ft09T9KKKo9VzEPYD4XXHOp2eDl6MB2OA9g1E7vQ18DMnTJHRya-Clw/exec';

// 預設站點。每支手機可以在「設定」裡自己改，不會影響別人。
window.BUS_DEFAULT_PAGES = [
  {
    id: 'xizhi', name: '汐止國小',
    sections: [
      { title: '往南港展覽館', from: '汐止國小', to: '南港展覽館',
        routes: ['605', '668', '919', '955', '藍22', '1032'] }
    ]
  },
  {
    id: 'lianxing', name: '連興街口',
    sections: [
      { title: '往南港展覽館', from: '連興街口', to: '南港展覽館',
        routes: ['589', '藍15', '605新台五線', '675', '678', '823', '951'] }
    ]
  },
  {
    id: 'nangang', name: '南港展覽館',
    sections: [
      { title: '往汐止國小', from: '南港展覽館', to: '汐止國小',
        routes: ['605', '668', '919', '955', '藍22', '1032'] },
      { title: '往連興街口', from: '南港展覽館', to: '連興街口',
        routes: ['589', '藍15', '605新台五線', '675', '678', '823', '951'] }
    ]
  }
];
