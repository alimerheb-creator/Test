// Going online: requests and web sockets, each answered on the main thread through a queue
#pragma once
#include <string>
namespace net {
struct Msg { int kind = 0, id = 0, status = 0; std::string head, body; };  // 1 an answer, 2 a failure, 3 open, 4 text, 5 bytes, 6 closed
int http(const std::string &method, const std::string &url, const std::string &headers, const std::string &body);
int ws(const std::string &url);
void wsSend(int id, const std::string &data, bool text);
void wsClose(int id, int code);
bool next(Msg &m);
void reset();
}  // namespace net
