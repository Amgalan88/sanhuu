-- Нэвтрээгүй хүнд (anon) хүснэгтийн эрх огт хэрэггүй. RLS аль хэдийн хаадаг;
-- энэ нь хоёр дахь түгжээ: дүрэм алдаатай болсон ч нэвтрээгүй хүн уншиж чадахгүй.
-- billing_info() функцийн эрх хэвээр (нэвтрэх дэлгэцийн үнэ).
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
