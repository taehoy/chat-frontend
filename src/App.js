import React, { useEffect, useMemo, useRef, useState } from "react";
import SockJS from "sockjs-client";
import { Client } from "@stomp/stompjs";

export default function App() {
  const [connected, setConnected] = useState(false);

  const [roomId, setRoomId] = useState("1");
  const [sender, setSender] = useState("taeho");
  const [content, setContent] = useState("");

  const [messages, setMessages] = useState([]);

  const clientRef = useRef(null);
  const subRef = useRef(null);

  const topic = useMemo(() => `/topic/room.${roomId}`, [roomId]);

  const connect = () => {
    if (clientRef.current && clientRef.current.active) return;

    const sock = new SockJS("http://localhost:8080/ws");

    const client = new Client({
      webSocketFactory: () => sock,
      reconnectDelay: 2000,
      onConnect: () => {
        setConnected(true);

        // 기존 구독이 있으면 끊고 새 토픽 구독
        if (subRef.current) subRef.current.unsubscribe();

        subRef.current = client.subscribe(topic, (frame) => {
          const body = JSON.parse(frame.body);
          setMessages((prev) => [...prev, body]);
        });
      },
      onDisconnect: () => setConnected(false),
      onStompError: (frame) => {
        console.error("STOMP error", frame.headers["message"], frame.body);
      },
    });

    client.activate();
    clientRef.current = client;
  };

  const disconnect = () => {
    if (subRef.current) {
      subRef.current.unsubscribe();
      subRef.current = null;
    }
    if (clientRef.current) {
      clientRef.current.deactivate();
      clientRef.current = null;
    }
    setConnected(false);
  };

  // roomId 바뀌면(연결된 상태에서) 이전 방 메시지 제거 후 새 방 토픽 재구독
  useEffect(() => {
    const client = clientRef.current;

    // 1 방 바뀌면 화면 초기화
    setMessages([]); // 이전 방 메시지 제거
    setContent(""); // 입력창 초기화

    // 2. 이전 메시지 이력 조회
    loadHistory(roomId);

    // 3. 연결 중이면 기존 구독 끝고 새 방 구독
    if (!client || !client.connected) return;

    if (subRef.current) subRef.current.unsubscribe();

    // 4. 새 방 구독
    subRef.current = client.subscribe(topic, (frame) => {
      const body = JSON.parse(frame.body);
      setMessages((prev) => [...prev, body]);
    });
  }, [roomId, topic]);

  // 첫 로딩 시 자동 연결(원하면 주석)
  useEffect(() => {
    connect();
    return () => disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 방 입장 시 이력 조회 
  const loadHistory = async (targetRoomId) => {
    try {
      const response = await fetch(
        `http://localhost:8080/api/chat/rooms/${targetRoomId}/messages`,
      );
      if (!response.ok) {
        throw new Error("채팅 이력 조회 실패");
      }

      const data = await response.json();
      setMessages(data);
    } catch (error) {
      console.error(error);
      setMessages([]);
    }
  };

  const sendMessage = () => {
    const client = clientRef.current;
    if (!client || !client.connected) return;
    if (!content.trim()) return;

    const msg = {
      roomId,
      sender,
      content,
      timestamp: Date.now(),
    };

    client.publish({
      destination: "/app/chat.send",
      body: JSON.stringify(msg),
    });

    setContent("");
  };

  const onEnter = (e) => {
    // 한글 조합이면 Enter 전송 막기
    if (e.nativeEvent.isComposing || e.keyCode === 299) return;

    if (e.key === "Enter") {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div
      style={{ maxWidth: 720, margin: "40px auto", fontFamily: "sans-serif" }}
    >
      <h2>WebSocket + STOMP 채팅</h2>

      <div
        style={{
          display: "flex",
          gap: 8,
          marginBottom: 12,
          alignItems: "center",
        }}
      >
        <span>상태: {connected ? "연결됨" : "끊김"}</span>
        <button onClick={connect} disabled={connected}>
          Connect
        </button>
        <button onClick={disconnect} disabled={!connected}>
          Disconnect
        </button>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          RoomId
          <input value={roomId} onChange={(e) => setRoomId(e.target.value)} />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          Sender
          <input value={sender} onChange={(e) => setSender(e.target.value)} />
        </label>
      </div>

      <div
        style={{
          border: "1px solid #ddd",
          borderRadius: 8,
          padding: 12,
          height: 360,
          overflow: "auto",
        }}
      >
        {messages.map((m, idx) => (
          <div key={idx} style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 12, opacity: 0.7 }}>
              [{m.roomId}] {m.sender} ·{" "}
              {new Date(m.timestamp).toLocaleTimeString()}
            </div>
            <div style={{ fontSize: 16 }}>{m.content}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <input
          style={{ flex: 1, padding: 10 }}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={onEnter}
          placeholder="메시지 입력 후 Enter"
        />
        <button onClick={sendMessage} disabled={!connected || !content.trim()}>
          Send
        </button>
      </div>

      <div style={{ marginTop: 10, fontSize: 12, opacity: 0.7 }}>
        구독 토픽: <code>{topic}</code> / 발행: <code>/app/chat.send</code>
      </div>
    </div>
  );
}
